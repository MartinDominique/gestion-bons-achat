/**
 * @file lib/services/invoice-payments.js
 * @description Helpers serveur pour le suivi des paiements de factures (état de compte).
 *              - Recalcule le montant crédité (amount_paid) et le statut d'une facture
 *                à partir de ses paiements (invoice_payments).
 *              - Calcul des intérêts de retard et des tranches de vieillissement (aging).
 * @version 1.3.0
 * @date 2026-12-03
 * @changelog
 *   1.3.0 - daysOverdue()/computeInterest() délèguent à lib/utils/paymentDelay.js (source
 *           unique du retard « à une date »: relevé ET date du paiement), calcul sur des
 *           dates YYYY-MM-DD sans fuseau horaire
 *   1.2.0 - loadInvoiceBalance(): solde restant robuste (paiements détaillés OU crédit
 *           historique amount_paid, le plus élevé) partagé par le garde-fou anti-double
 *           paiement de l'API; lecture facture via maybeSingle + message d'erreur détaillé
 *   1.1.0 - Notes de crédit (factures à total négatif): statut « payée » quand le solde
 *           créditeur est ramené à zéro (remboursement/application), « partielle » sinon
 *   1.0.0 - Version initiale (module État de compte client)
 */

const { daysLate, interestForDays } = require('../utils/paymentDelay');

// Tolérance pour les arrondis monétaires (0,5 cent)
const EPSILON = 0.005;

/**
 * Recalcule amount_paid + statut d'une facture à partir de ses paiements,
 * puis met à jour la table invoices.
 *
 * amount_paid = Σ(amount + discount_applied)  → "montant crédité" (encaissé + escompte)
 * solde       = total - amount_paid
 * statut:
 *   - 'paid'    si solde <= 0
 *   - 'partial' si 0 < amount_paid (et solde > 0)
 *   - sinon on retombe sur 'sent' (si déjà envoyée) ou 'draft'
 *
 * Note de crédit (total négatif): le solde est négatif et le « paiement » l'est aussi
 * (remboursement au client ou application sur une autre facture). Elle est donc
 * considérée réglée quand son solde revient à zéro, pas quand il devient négatif.
 *
 * @param {object} supabaseAdmin - Client Supabase admin
 * @param {number} invoiceId
 * @returns {Promise<{amount_paid:number, balance:number, status:string}>}
 */
async function recomputeInvoiceStatus(supabaseAdmin, invoiceId) {
  const id = parseInt(invoiceId);

  const { data: invoice, error: invErr } = await supabaseAdmin
    .from('invoices')
    .select('id, total, sent_at, status')
    .eq('id', id)
    .maybeSingle();

  if (invErr) {
    throw new Error(`Lecture de la facture impossible pour le recalcul du paiement (${invErr.message})`);
  }
  if (!invoice) {
    throw new Error('Facture introuvable pour recalcul du paiement');
  }

  const { data: payments, error: payErr } = await supabaseAdmin
    .from('invoice_payments')
    .select('amount, discount_applied')
    .eq('invoice_id', id);

  if (payErr) throw payErr;

  const credited = sumCredited(payments);
  const total = Number(invoice.total) || 0;
  const balance = total - credited;

  const isCredit = total < -EPSILON;

  let status;
  let paid_at = null;
  if (Math.abs(balance) <= EPSILON && Math.abs(total) > EPSILON) {
    // Facture réglée (ou note de crédit remboursée/appliquée en totalité)
    status = 'paid';
    paid_at = new Date().toISOString();
  } else if (!isCredit && balance <= EPSILON && total > 0) {
    // Surpaiement d'une facture ordinaire: considérée réglée
    status = 'paid';
    paid_at = new Date().toISOString();
  } else if (Math.abs(credited) > EPSILON) {
    status = 'partial';
  } else {
    // Aucun paiement: revenir à l'état d'envoi
    status = invoice.sent_at ? 'sent' : 'draft';
  }

  const updates = {
    amount_paid: Math.round(credited * 100) / 100,
    status,
    updated_at: new Date().toISOString(),
  };
  // Ne fixer/effacer paid_at que sur transition vers/depuis 'paid'
  if (status === 'paid') {
    updates.paid_at = paid_at;
  } else if (invoice.status === 'paid') {
    updates.paid_at = null;
  }

  const { error: updErr } = await supabaseAdmin
    .from('invoices')
    .update(updates)
    .eq('id', id);

  if (updErr) throw updErr;

  return { amount_paid: updates.amount_paid, balance: Math.round(balance * 100) / 100, status };
}

/**
 * Somme des montants crédités (encaissé + escompte) d'une liste de paiements.
 * @param {Array<{amount:number, discount_applied:number}>} payments
 * @returns {number}
 */
function sumCredited(payments) {
  return (payments || []).reduce(
    (sum, p) => sum + (Number(p.amount) || 0) + (Number(p.discount_applied) || 0),
    0
  );
}

/**
 * Charge une facture avec son solde RESTANT réel, calculé comme dans l'état de compte:
 * crédit = paiements détaillés (invoice_payments) OU crédit historique (amount_paid
 * rempli par le backfill, sans lignes de paiement), le plus élevé des deux.
 *
 * Robuste même si un recalcul précédent a échoué (amount_paid pas à jour): ce sont
 * les lignes de paiement qui font foi. Sert de garde-fou contre le double
 * enregistrement d'un paiement.
 *
 * @param {object} supabaseAdmin
 * @param {number|string} invoiceId
 * @returns {Promise<null|{invoice:object, payments:Array, credited:number, balance:number, isCredit:boolean}>}
 *          null si la facture n'existe pas
 */
async function loadInvoiceBalance(supabaseAdmin, invoiceId) {
  const id = parseInt(invoiceId);

  const { data: invoice, error: invErr } = await supabaseAdmin
    .from('invoices')
    .select('id, client_id, total, amount_paid, invoice_number, status')
    .eq('id', id)
    .maybeSingle();

  if (invErr) {
    throw new Error(`Lecture de la facture impossible (${invErr.message})`);
  }
  if (!invoice) return null;

  const { data: payments, error: payErr } = await supabaseAdmin
    .from('invoice_payments')
    .select('id, amount, discount_applied, payment_date')
    .eq('invoice_id', id);

  if (payErr) throw payErr;

  const total = Number(invoice.total) || 0;
  const isCredit = total < -EPSILON;
  const detailed = sumCredited(payments);
  const stored = Number(invoice.amount_paid) || 0;
  // Même logique que statement-data.js: le crédit historique (amount_paid sans lignes
  // de paiement) reste acquis; sur une note de crédit le règlement est négatif.
  const credited = isCredit ? Math.min(detailed, stored) : Math.max(detailed, stored);
  const balance = Math.round((total - credited) * 100) / 100;

  return {
    invoice,
    payments: payments || [],
    credited: Math.round(credited * 100) / 100,
    balance,
    isCredit,
  };
}

/**
 * Nombre de jours de retard d'une facture (par rapport à due_date).
 * @param {string} dueDate - YYYY-MM-DD
 * @param {Date|string} [asOf=now] - Date ou YYYY-MM-DD
 * @returns {number} jours de retard (0 si pas échue)
 */
function daysOverdue(dueDate, asOf = new Date()) {
  if (!dueDate) return 0;
  // asOf: Date (midi UTC côté relevé) ou chaîne YYYY-MM-DD; comparaison jour à jour
  const ref = typeof asOf === 'string' ? asOf : asOf.toISOString().split('T')[0];
  return daysLate(String(dueDate).slice(0, 10), ref);
}

/**
 * Calcule l'intérêt de retard sur un solde.
 * intérêt = solde × (tauxAnnuel/100) × (joursRetard/365)
 * @param {number} balance - Solde dû
 * @param {string} dueDate - YYYY-MM-DD
 * @param {number} annualRatePct - Taux annuel en %
 * @param {Date} [asOf=now]
 * @returns {number} montant d'intérêt (arrondi 2 décimales)
 */
function computeInterest(balance, dueDate, annualRatePct, asOf = new Date()) {
  return interestForDays(balance, daysOverdue(dueDate, asOf), annualRatePct);
}

/**
 * Détermine la tranche de vieillissement d'une facture (basée sur les jours de retard).
 * @param {string} dueDate - YYYY-MM-DD
 * @param {Date} [asOf=now]
 * @returns {'current'|'d1_30'|'d31_60'|'d61_90'|'d90_plus'}
 */
function agingBucket(dueDate, asOf = new Date()) {
  const days = daysOverdue(dueDate, asOf);
  if (days <= 0) return 'current';
  if (days <= 30) return 'd1_30';
  if (days <= 60) return 'd31_60';
  if (days <= 90) return 'd61_90';
  return 'd90_plus';
}

module.exports = {
  recomputeInvoiceStatus,
  loadInvoiceBalance,
  sumCredited,
  daysOverdue,
  computeInterest,
  agingBucket,
};
