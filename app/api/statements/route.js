/**
 * @file app/api/statements/route.js
 * @description API liste des états de compte clients
 *              - GET: liste des clients avec leur solde dû (factures non payées),
 *                nb de factures ouvertes, montant en retard, intérêts estimés.
 *                Param ?all=true pour inclure les clients sans solde.
 *                Param ?search= pour filtrer par nom de client.
 *              - Les notes de crédit (factures à total négatif) réduisent le solde du
 *                client; un client dont le compte est créditeur reste listé.
 *              - Compte payeur commun: les fiches regroupées (clients.billing_parent_id)
 *                forment UNE seule ligne, sous un seul nom.
 *              - Dernier relevé envoyé par client (last_statement_sent_at / last_statement_date,
 *                table statement_sends; null si jamais envoyé ou migration absente)
 * @version 1.3.0
 * @date 2026-12-19
 * @changelog
 *   1.3.0 - Dernier relevé envoyé par client (colonne « Dernier relevé » de la liste); lecture
 *           tolérante si la table statement_sends n'existe pas encore
 *   1.2.0 - Compte payeur commun: agrégation par fiche payeur, nom du relevé
 *           (statement_name), champ members; la recherche couvre aussi les fiches regroupées
 *   1.1.0 - Notes de crédit prises en compte: solde net (charges - crédits), champ
 *           credit_balance par client, clients au solde créditeur listés
 *   1.0.0 - Version initiale (module État de compte client)
 */

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseAdmin';
import { computeInterest, daysOverdue } from '../../../lib/services/invoice-payments';
import { loadBillingMap } from '../../../lib/services/billing-group';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const EPSILON = 0.005;

/**
 * GET /api/statements
 * Agrège les factures par client pour produire la liste des états de compte.
 */
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const includeAll = searchParams.get('all') === 'true';
    const search = (searchParams.get('search') || '').trim().toLowerCase();

    // Taux d'intérêt configurable
    const { data: settings } = await supabaseAdmin
      .from('settings')
      .select('late_interest_annual_rate')
      .eq('id', 1)
      .single();
    const interestRate = Number(settings?.late_interest_annual_rate) || 0;

    // Toutes les factures émises (hors brouillon)
    const { data: invoices, error } = await supabaseAdmin
      .from('invoices')
      .select('id, client_id, client_name, total, amount_paid, status, due_date, invoice_date')
      .in('status', ['sent', 'partial', 'paid']);

    if (error) throw error;

    // Compte payeur commun (U1 + U2 = une seule ligne)
    const billing = await loadBillingMap(supabaseAdmin);

    // Dernier relevé envoyé par fiche payeur (historique; tolérant si la table manque)
    const lastSendByHead = new Map();
    try {
      for (let from = 0; ; from += 1000) {
        const { data: sends, error: sendErr } = await supabaseAdmin
          .from('statement_sends')
          .select('client_id, sent_at, statement_date')
          .order('sent_at', { ascending: false })
          .range(from, from + 999);
        if (sendErr) throw sendErr;
        for (const s of sends || []) {
          const head = billing.headOf(s.client_id);
          if (!lastSendByHead.has(head)) {
            lastSendByHead.set(head, { sent_at: s.sent_at, statement_date: s.statement_date });
          }
        }
        if (!sends || sends.length < 1000) break;
      }
    } catch (e) {
      console.warn('Dernier relevé envoyé indisponible (statement_sends):', e.message);
    }

    const now = new Date();
    const byClient = new Map();

    for (const inv of invoices || []) {
      const total = Number(inv.total) || 0;
      const balance = total - (Number(inv.amount_paid) || 0);
      // Note de crédit (facture à total négatif): son solde créditeur reste ouvert
      // tant qu'il n'est pas remboursé/appliqué, et vient réduire le solde du client.
      const isCredit = total < -EPSILON;
      const isOpen = Math.abs(balance) > EPSILON;

      const headId = inv.client_id ? billing.headOf(inv.client_id) : null;
      const key = headId ?? `name:${inv.client_name}`;
      if (!byClient.has(key)) {
        const grouped = headId ? billing.isGroup(headId) : false;
        const customName = headId && (grouped || billing.hasCustomName(headId))
          ? billing.displayName(headId)
          : null;
        byClient.set(key, {
          client_id: headId || null,
          client_name: customName || inv.client_name || 'Client inconnu',
          // Fiches regroupées sous ce compte payeur (vide si client autonome)
          members: grouped ? billing.membersOf(headId).map(m => m.name) : [],
          open_count: 0,
          credit_count: 0,
          total_invoices: 0,
          balance: 0,
          credit_balance: 0,
          overdue_balance: 0,
          interest: 0,
          oldest_due_date: null,
          max_days_overdue: 0,
          last_statement_sent_at: headId ? (lastSendByHead.get(headId)?.sent_at || null) : null,
          last_statement_date: headId ? (lastSendByHead.get(headId)?.statement_date || null) : null,
        });
      }
      const agg = byClient.get(key);
      agg.total_invoices += 1;

      if (isOpen) {
        agg.balance += balance;
        if (isCredit) {
          // Ni retard ni intérêts sur un crédit
          agg.credit_count += 1;
          agg.credit_balance += Math.abs(balance);
        } else {
          agg.open_count += 1;
          const od = daysOverdue(inv.due_date, now);
          if (od > 0) {
            agg.overdue_balance += balance;
            agg.interest += computeInterest(balance, inv.due_date, interestRate, now);
            if (od > agg.max_days_overdue) agg.max_days_overdue = od;
            if (!agg.oldest_due_date || inv.due_date < agg.oldest_due_date) {
              agg.oldest_due_date = inv.due_date;
            }
          }
        }
      }
    }

    let list = Array.from(byClient.values()).map(c => {
      const balance = Math.round(c.balance * 100) / 100;
      // Compte soldé ou créditeur: aucun intérêt de retard à réclamer
      const interest = balance > EPSILON ? Math.round(c.interest * 100) / 100 : 0;
      return {
        ...c,
        balance,
        credit_balance: Math.round(c.credit_balance * 100) / 100,
        overdue_balance: Math.round(c.overdue_balance * 100) / 100,
        interest,
      };
    });

    if (!includeAll) {
      // Solde créditeur inclus: un crédit à appliquer doit rester visible
      list = list.filter(c => Math.abs(c.balance) > EPSILON || c.credit_balance > EPSILON);
    }

    if (search) {
      list = list.filter(c =>
        [c.client_name, ...(c.members || [])].some(n => (n || '').toLowerCase().includes(search))
      );
    }

    // Tri: solde dû décroissant (les plus gros débiteurs d'abord)
    list.sort((a, b) => b.balance - a.balance);

    const totals = list.reduce(
      (acc, c) => {
        acc.balance += c.balance;
        acc.overdue_balance += c.overdue_balance;
        acc.interest += c.interest;
        return acc;
      },
      { balance: 0, overdue_balance: 0, interest: 0 }
    );

    return NextResponse.json({
      success: true,
      data: list,
      totals: {
        balance: Math.round(totals.balance * 100) / 100,
        overdue_balance: Math.round(totals.overdue_balance * 100) / 100,
        interest: Math.round(totals.interest * 100) / 100,
        client_count: list.length,
      },
      interest_rate: interestRate,
    });
  } catch (error) {
    console.error('GET /api/statements error:', error);
    return NextResponse.json(
      { success: false, error: 'Erreur lors du chargement des états de compte', details: error.message },
      { status: 500 }
    );
  }
}
