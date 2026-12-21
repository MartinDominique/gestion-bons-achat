/**
 * @file lib/services/aging-report.js
 * @description Rapport « Âge des comptes clients » (lecture seule, aucune table nouvelle).
 *              - À une date du rapport (as_of, défaut aujourd'hui, fuseau Québec): factures
 *                émises au plus tard à cette date (statuts sent / partial / paid, jamais les
 *                brouillons), solde = total − paiements reçus au plus tard à cette date
 *                (invoiceBalanceAsOf() de statement-data.js: MÊMES chiffres que l'état de compte,
 *                donc amount_paid et status ne sont jamais la référence).
 *              - Soldes non nuls seulement; les notes de crédit (négatives) restent.
 *              - Tranches: lib/utils/agingBuckets.js (base « date de facture » comme Acomba,
 *                ou « échéance » comme l'état de compte).
 *              - Regroupé par client PAYEUR (clients.billing_parent_id, lib/services/billing-group.js),
 *                nom du relevé (statement_name) sinon nom de la fiche, comme l'état de compte.
 *              - Lecture paginée (1000) pour les clients et les factures; paiements par lots.
 *              - Partagé par GET /api/reports/aging, l'écran, le PDF/CSV et la pièce jointe du
 *                courriel de sauvegarde.
 * @version 1.0.0
 * @date 2026-12-21
 * @changelog
 *   1.0.0 - Version initiale
 */

const { invoiceBalanceAsOf, normalizeAsOf, todayQuebec } = require('./statement-data');
const { loadBillingMap } = require('./billing-group');
const {
  normalizeBasis,
  bucketDefs,
  classify,
  sumBuckets,
  bucketPercents,
} = require('../utils/agingBuckets');

const EPSILON = 0.005;
const PAGE = 1000;
const IN_CHUNK = 200;

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** Lecture paginée complète d'une table (tri stable sur id). */
async function fetchAll(query) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

/**
 * Construit le rapport d'âge des comptes.
 *
 * @param {object} supabaseAdmin - Client Supabase admin (service_role)
 * @param {object} [options]
 * @param {string} [options.asOf] - Date du rapport YYYY-MM-DD (défaut: aujourd'hui, Québec)
 * @param {'invoice'|'due'} [options.basis] - Base des tranches (défaut: 'invoice')
 * @returns {Promise<object>} { as_of, basis, buckets, clients[], totals, ... }
 */
async function buildAgingReport(supabaseAdmin, options = {}) {
  const asOf = normalizeAsOf(options.asOf);
  const basis = normalizeBasis(options.basis);
  const defs = bucketDefs(basis);

  const billing = await loadBillingMap(supabaseAdmin);

  const clients = await fetchAll((from, to) => supabaseAdmin
    .from('clients')
    .select('id, name, company, address')
    .order('id', { ascending: true })
    .range(from, to));
  const clientById = new Map(clients.map(c => [Number(c.id), c]));

  const invoices = await fetchAll((from, to) => supabaseAdmin
    .from('invoices')
    .select('id, client_id, client_name, invoice_number, source_number, source_type, invoice_date, due_date, total, amount_paid, status')
    .in('status', ['sent', 'partial', 'paid'])
    .lte('invoice_date', asOf)
    .order('invoice_date', { ascending: true })
    .order('id', { ascending: true })
    .range(from, to));

  // Paiements de ces factures, par lots (longueur d'URL)
  const paymentsByInvoice = {};
  const ids = invoices.map(i => i.id);
  for (let i = 0; i < ids.length; i += IN_CHUNK) {
    const chunk = ids.slice(i, i + IN_CHUNK);
    const { data, error } = await supabaseAdmin
      .from('invoice_payments')
      .select('invoice_id, amount, discount_applied, payment_date')
      .in('invoice_id', chunk)
      .order('payment_date', { ascending: true });
    if (error) throw error;
    for (const p of data || []) {
      if (!paymentsByInvoice[p.invoice_id]) paymentsByInvoice[p.invoice_id] = [];
      paymentsByInvoice[p.invoice_id].push(p);
    }
  }

  // Lignes ouvertes, regroupées par fiche payeur
  const groups = new Map();
  for (const inv of invoices) {
    const { total, isCredit, credited, balance } = invoiceBalanceAsOf(inv, paymentsByInvoice[inv.id], asOf);
    if (Math.abs(balance) <= EPSILON) continue;

    const { days, bucket } = classify({ invoice_date: inv.invoice_date, due_date: inv.due_date, is_credit: isCredit, balance }, asOf, basis);
    const head = billing.headOf(inv.client_id) || Number(inv.client_id);

    if (!groups.has(head)) groups.set(head, []);
    groups.get(head).push({
      id: inv.id,
      client_id: inv.client_id,
      client_label: null, // renseigné plus bas pour un regroupement
      invoice_number: inv.invoice_number,
      source_number: inv.source_number || null,
      source_type: inv.source_type || null,
      invoice_date: inv.invoice_date,
      due_date: inv.due_date,
      total: round2(total),
      paid: credited,
      balance,
      is_credit: isCredit,
      days,
      bucket,
    });
  }

  const clientsOut = [];
  for (const [head, lines] of groups) {
    const fiche = clientById.get(head) || {};
    const members = billing.membersOf(head);
    const isGroup = members.length > 1;
    const memberName = Object.fromEntries(members.map(m => [m.id, m.name]));
    if (isGroup) {
      for (const l of lines) l.client_label = memberName[Number(l.client_id)] || null;
    }
    const sums = sumBuckets(lines, basis);
    const name = billing.displayName(head)
      || fiche.name
      || fiche.company
      || lines[0]?.client_name
      || `Client #${head}`;
    clientsOut.push({
      id: head,
      name,
      company: !isGroup && fiche.company && fiche.company !== name ? fiche.company : null,
      address: fiche.address || '',
      members: isGroup ? members.map(m => m.name).filter(Boolean) : [],
      invoice_count: lines.length,
      credit_count: lines.filter(l => l.is_credit).length,
      balance: sums.balance,
      buckets: sums.buckets,
      invoices: lines,
    });
  }

  // Solde décroissant, puis nom (fr-CA) pour un ordre stable
  clientsOut.sort((a, b) => (b.balance - a.balance) || a.name.localeCompare(b.name, 'fr-CA'));

  const allLines = clientsOut.flatMap(c => c.invoices);
  const totalSums = sumBuckets(allLines, basis);

  return {
    as_of: asOf,
    is_today: asOf === todayQuebec(),
    basis,
    buckets: defs,
    clients: clientsOut,
    totals: {
      balance: totalSums.balance,
      buckets: totalSums.buckets,
      percents: bucketPercents(totalSums.buckets, totalSums.balance),
      invoice_count: allLines.length,
      credit_count: allLines.filter(l => l.is_credit).length,
      client_count: clientsOut.length,
    },
    generated_at: new Date().toISOString(),
  };
}

module.exports = { buildAgingReport };
