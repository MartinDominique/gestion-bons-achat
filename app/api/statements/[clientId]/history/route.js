/**
 * @file app/api/statements/[clientId]/history/route.js
 * @description Historique de l'état de compte d'un client (section « Historique » de la fiche):
 *              - sends: relevés ENVOYÉS par courriel (table statement_sends, snapshot figé par
 *                envoi: date du relevé, destinataires, solde, intérêts facturés ou non, factures
 *                incluses avec leur retard à ce moment, PDF)
 *              - invoice_sends: par facture, combien de fois elle a figuré sur un relevé envoyé
 *                et la date du dernier (mention « Relevé envoyé 3× · dernier 15 nov. »)
 *              - payments: TOUS les paiements reçus du client (factures payées comprises, qui
 *                ne sont plus sur le relevé « open item »), regroupés par saisie (même date,
 *                mode, référence, created_at ± 2 min — même règle que /api/invoices/[id]/payments)
 *              - ?pdf=<send_id>: URL signée fraîche (1 h) du PDF d'un envoi (bucket privé)
 *              - Compte payeur commun: couvre toutes les fiches regroupées (comme le relevé)
 *              - Tolérant: si la migration 20261219 n'est pas passée, sends = [] et
 *                sends_available = false (les paiements restent disponibles)
 * @version 1.0.0
 * @date 2026-12-19
 * @changelog
 *   1.0.0 - Version initiale (historique des relevés envoyés + des paiements)
 */

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../../../lib/supabaseAdmin';
import { loadBillingMap } from '../../../../../lib/services/billing-group';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const PAGE = 1000;
// Fenêtre (ms) autour de created_at pour reconnaître les lignes d'une même saisie
const GROUP_WINDOW_MS = 2 * 60 * 1000;

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const norm = (s) => (s || '').trim().toLowerCase();

/** Lecture paginée (une table peut dépasser 1000 lignes). */
async function fetchAll(buildQuery) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await buildQuery().range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

/** Table statement_sends absente (migration non passée)? */
const isMissingTable = (error) =>
  error && (error.code === '42P01' || /statement_sends/.test(error.message || '') && /does not exist|not find/i.test(error.message || ''));

/**
 * GET /api/statements/[clientId]/history
 * GET /api/statements/[clientId]/history?pdf=<send_id>
 */
export async function GET(request, { params }) {
  try {
    const requestedId = parseInt(params.clientId);
    if (!requestedId) {
      return NextResponse.json({ success: false, error: 'Client invalide' }, { status: 400 });
    }
    const { searchParams } = new URL(request.url);

    const billing = await loadBillingMap(supabaseAdmin);
    const headId = billing.headOf(requestedId) || requestedId;
    const memberIds = billing.membersOf(headId).map(m => m.id);
    if (!memberIds.includes(headId)) memberIds.push(headId);
    if (!memberIds.includes(requestedId)) memberIds.push(requestedId);

    // ---- URL signée du PDF d'un envoi ----
    const pdfSendId = parseInt(searchParams.get('pdf'));
    if (pdfSendId) {
      const { data: send, error } = await supabaseAdmin
        .from('statement_sends')
        .select('id, client_id, pdf_path')
        .eq('id', pdfSendId)
        .maybeSingle();
      if (error) throw error;
      if (!send || !memberIds.includes(Number(send.client_id))) {
        return NextResponse.json({ success: false, error: 'Envoi introuvable' }, { status: 404 });
      }
      if (!send.pdf_path) {
        return NextResponse.json({ success: false, error: 'Aucun PDF conservé pour cet envoi' }, { status: 404 });
      }
      const { data: urlData, error: urlErr } = await supabaseAdmin
        .storage.from('invoices')
        .createSignedUrl(send.pdf_path, 60 * 60);
      if (urlErr || !urlData?.signedUrl) {
        return NextResponse.json(
          { success: false, error: `PDF indisponible dans le stockage: ${urlErr?.message || 'inconnu'}` },
          { status: 404 }
        );
      }
      return NextResponse.json({ success: true, pdf_url: urlData.signedUrl });
    }

    // ---- Relevés envoyés ----
    let sends = [];
    let sendsAvailable = true;
    try {
      sends = await fetchAll(() => supabaseAdmin
        .from('statement_sends')
        .select('id, client_id, client_name, statement_date, sent_at, sent_to, cc, include_interest, interest_rate, balance, interest, total_due, open_count, credit_count, invoices, pdf_path')
        .in('client_id', memberIds)
        .order('sent_at', { ascending: false })
        .order('id', { ascending: false }));
    } catch (e) {
      if (!isMissingTable(e)) throw e;
      sendsAvailable = false;
      console.warn('statement_sends indisponible (migration 20261219 non passée):', e.message);
    }

    const sendsOut = sends.map(s => ({
      id: s.id,
      client_name: s.client_name,
      statement_date: s.statement_date,
      sent_at: s.sent_at,
      sent_to: Array.isArray(s.sent_to) ? s.sent_to : [],
      cc: s.cc,
      include_interest: s.include_interest !== false,
      interest_rate: s.interest_rate != null ? Number(s.interest_rate) : null,
      balance: round2(s.balance),
      interest: round2(s.interest),
      total_due: round2(s.total_due),
      open_count: Number(s.open_count) || 0,
      credit_count: Number(s.credit_count) || 0,
      invoices: Array.isArray(s.invoices) ? s.invoices : [],
      has_pdf: !!s.pdf_path,
    }));

    // Par facture: nombre de relevés envoyés qui la contenaient + dernier envoi
    const invoiceSends = {};
    for (const s of sendsOut) {
      for (const inv of s.invoices) {
        if (!inv?.invoice_id) continue;
        const cur = invoiceSends[inv.invoice_id] || { count: 0, last_sent_at: null, last_statement_date: null };
        cur.count += 1;
        // sends triés du plus récent au plus ancien: le premier vu est le dernier envoi
        if (!cur.last_sent_at) {
          cur.last_sent_at = s.sent_at;
          cur.last_statement_date = s.statement_date;
        }
        invoiceSends[inv.invoice_id] = cur;
      }
    }

    // ---- Paiements reçus (toutes les factures du client, payées comprises) ----
    const invoices = await fetchAll(() => supabaseAdmin
      .from('invoices')
      .select('id, client_id, invoice_number, source_number, invoice_date, due_date, total, amount_paid, status')
      .in('client_id', memberIds)
      .order('id', { ascending: true }));
    const invoiceById = Object.fromEntries(invoices.map(i => [i.id, i]));
    const invoiceIds = invoices.map(i => i.id);
    const isGroup = billing.isGroup(headId);
    const memberNameById = Object.fromEntries(billing.membersOf(headId).map(m => [m.id, m.name]));

    let payments = [];
    if (invoiceIds.length > 0) {
      payments = await fetchAll(() => supabaseAdmin
        .from('invoice_payments')
        .select('id, invoice_id, client_id, payment_date, amount, discount_applied, method, reference, notes, created_at')
        .in('invoice_id', invoiceIds)
        .order('payment_date', { ascending: false })
        .order('id', { ascending: false }));
    }

    // Regroupement par saisie (une ligne invoice_payments par facture cochée)
    const groups = [];
    for (const p of payments) {
      const t = p.created_at ? new Date(p.created_at).getTime() : null;
      let g = groups.find(x =>
        x.payment_date === p.payment_date &&
        (x.method || '') === (p.method || '') &&
        norm(x.reference) === norm(p.reference) &&
        (t === null || x.created_ms === null || Math.abs(x.created_ms - t) <= GROUP_WINDOW_MS)
      );
      if (!g) {
        g = {
          key: `${p.payment_date}|${p.method || ''}|${norm(p.reference)}|${p.id}`,
          payment_date: p.payment_date,
          method: p.method,
          reference: p.reference,
          notes: p.notes,
          created_at: p.created_at,
          created_ms: t,
          amount: 0,
          discount: 0,
          lines: [],
        };
        groups.push(g);
      }
      const inv = invoiceById[p.invoice_id];
      g.amount += Number(p.amount) || 0;
      g.discount += Number(p.discount_applied) || 0;
      if (!g.notes && p.notes) g.notes = p.notes;
      g.lines.push({
        payment_id: p.id,
        invoice_id: p.invoice_id,
        invoice_number: inv?.invoice_number || `#${p.invoice_id}`,
        source_number: inv?.source_number || null,
        invoice_date: inv?.invoice_date || null,
        due_date: inv?.due_date || null,
        invoice_total: inv ? round2(inv.total) : null,
        is_credit: inv ? Number(inv.total) < -0.005 : false,
        status: inv?.status || null,
        client_label: isGroup && inv ? (memberNameById[inv.client_id] || null) : null,
        amount: round2(p.amount),
        discount_applied: round2(p.discount_applied),
      });
    }
    const paymentsOut = groups
      .sort((a, b) => (b.payment_date || '').localeCompare(a.payment_date || '') || (b.created_ms || 0) - (a.created_ms || 0))
      .map(g => ({
        key: g.key,
        payment_date: g.payment_date,
        method: g.method,
        reference: g.reference,
        notes: g.notes,
        created_at: g.created_at,
        amount: round2(g.amount),
        discount: round2(g.discount),
        credited: round2(g.amount + g.discount),
        invoice_count: g.lines.length,
        lines: g.lines.sort((a, b) => String(a.invoice_number).localeCompare(String(b.invoice_number), 'fr-CA')),
      }));

    // Factures payées sans aucune ligne de paiement (avant le module, juin 2026)
    const legacyPaidCount = invoices.filter(i =>
      i.status === 'paid' && !payments.some(p => p.invoice_id === i.id)
    ).length;

    return NextResponse.json({
      success: true,
      data: {
        head_id: headId,
        sends: sendsOut,
        sends_available: sendsAvailable,
        invoice_sends: invoiceSends,
        payments: paymentsOut,
        payment_line_count: payments.length,
        legacy_paid_count: legacyPaidCount,
      },
    });
  } catch (error) {
    console.error('GET /api/statements/[clientId]/history error:', error);
    return NextResponse.json(
      { success: false, error: 'Erreur lors de la lecture de l\'historique', details: error.message },
      { status: 500 }
    );
  }
}
