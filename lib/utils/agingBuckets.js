/**
 * @file lib/utils/agingBuckets.js
 * @description Rapport « Âge des comptes clients »: tranches d'âge d'une facture ouverte.
 *              - Deux bases de calcul:
 *                  'invoice' (défaut, présentation Acomba « (Facture) »): jours depuis la DATE
 *                             DE FACTURE → Courant (0-30), 30 jours (31-60), 60 jours (61-90),
 *                             90 jours (91 et plus);
 *                  'due'     (comme l'état de compte): jours de RETARD depuis l'échéance →
 *                             Courant (non échu), 1-30, 31-60, 61-90, 90+ (mêmes clés que
 *                             l'aging de lib/services/statement-data.js).
 *              - Une note de crédit (solde négatif) est classée par son âge en base 'invoice'
 *                (comme Acomba) et au « Courant » en base 'due' (comme l'état de compte).
 *              - Module pur (CommonJS, sans Supabase): testé par agingBuckets.test.js, utilisé
 *                par le service serveur, l'écran, le PDF et le CSV.
 * @version 1.0.0
 * @date 2026-12-21
 * @changelog
 *   1.0.0 - Version initiale
 */

const { daysBetween, daysLate } = require('./paymentDelay');

const BASES = ['invoice', 'due'];

const BASIS_LABELS = {
  invoice: 'Date de facture',
  due: 'Échéance',
};

/**
 * Définition des tranches pour une base de calcul, dans l'ordre d'affichage.
 * min/max = bornes incluses en jours (max null = sans limite).
 */
const BUCKET_DEFS = {
  invoice: [
    { key: 'b0', label: 'Courant', short: 'Courant', range: '0-30 j', min: null, max: 30 },
    { key: 'b30', label: '30 jours', short: '30 j', range: '31-60 j', min: 31, max: 60 },
    { key: 'b60', label: '60 jours', short: '60 j', range: '61-90 j', min: 61, max: 90 },
    { key: 'b90', label: '90 jours', short: '90 j', range: '91 j et +', min: 91, max: null },
  ],
  due: [
    { key: 'current', label: 'Courant', short: 'Courant', range: 'non échu', min: null, max: 0 },
    { key: 'd1_30', label: '1-30 jours', short: '1-30 j', range: '1-30 j de retard', min: 1, max: 30 },
    { key: 'd31_60', label: '31-60 jours', short: '31-60 j', range: '31-60 j de retard', min: 31, max: 60 },
    { key: 'd61_90', label: '61-90 jours', short: '61-90 j', range: '61-90 j de retard', min: 61, max: 90 },
    { key: 'd90_plus', label: '90+ jours', short: '90+ j', range: '91 j et + de retard', min: 91, max: null },
  ],
};

/** Base valide ('invoice' par défaut). */
function normalizeBasis(basis) {
  return BASES.includes(basis) ? basis : 'invoice';
}

/** Tranches d'une base (copie). */
function bucketDefs(basis) {
  return BUCKET_DEFS[normalizeBasis(basis)].map(b => ({ ...b }));
}

/**
 * Âge d'une facture à la date du rapport, en jours.
 * - 'invoice': jours écoulés depuis la date de facture (0 le jour même, jamais négatif);
 * - 'due': jours de retard depuis l'échéance (0 si non échue ou sans échéance).
 * @param {{invoice_date?:string, due_date?:string}} inv
 * @param {string} asOf YYYY-MM-DD
 * @param {string} basis
 * @returns {number}
 */
function agingDays(inv, asOf, basis) {
  if (normalizeBasis(basis) === 'due') {
    return daysLate(String(inv.due_date || '').slice(0, 10), asOf);
  }
  const d = daysBetween(String(inv.invoice_date || '').slice(0, 10), asOf);
  return d === null || d < 0 ? 0 : d;
}

/**
 * Clé de la tranche pour un nombre de jours.
 * @param {number} days
 * @param {string} basis
 * @returns {string}
 */
function bucketForDays(days, basis) {
  const defs = BUCKET_DEFS[normalizeBasis(basis)];
  const n = Number(days) || 0;
  for (const b of defs) {
    if (b.max === null || n <= b.max) return b.key;
  }
  return defs[defs.length - 1].key;
}

/**
 * Jours + tranche d'une facture ouverte.
 * @param {{invoice_date?:string, due_date?:string, is_credit?:boolean, balance?:number}} inv
 * @param {string} asOf
 * @param {string} basis
 * @returns {{days:number, bucket:string}}
 */
function classify(inv, asOf, basis) {
  const b = normalizeBasis(basis);
  const isCredit = inv.is_credit === true || (Number(inv.balance) || 0) < 0;
  const days = agingDays(inv, asOf, b);
  // Base échéance: un crédit n'est jamais « en retard » (même règle que l'état de compte)
  if (b === 'due' && isCredit) return { days: 0, bucket: defsFirstKey(b) };
  return { days, bucket: bucketForDays(days, b) };
}

function defsFirstKey(basis) {
  return BUCKET_DEFS[normalizeBasis(basis)][0].key;
}

/** Objet { clé de tranche: 0 } pour une base. */
function emptyBuckets(basis) {
  const out = {};
  for (const b of BUCKET_DEFS[normalizeBasis(basis)]) out[b.key] = 0;
  return out;
}

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * Somme des soldes par tranche + total, à partir de lignes { balance, bucket }.
 * @param {Array<{balance:number, bucket:string}>} lines
 * @param {string} basis
 * @returns {{ balance:number, buckets:Object, count:number }}
 */
function sumBuckets(lines, basis) {
  const buckets = emptyBuckets(basis);
  let balance = 0;
  for (const l of lines || []) {
    const v = Number(l.balance) || 0;
    balance += v;
    if (buckets[l.bucket] === undefined) buckets[l.bucket] = 0;
    buckets[l.bucket] += v;
  }
  for (const k of Object.keys(buckets)) buckets[k] = round2(buckets[k]);
  return { balance: round2(balance), buckets, count: (lines || []).length };
}

/**
 * Pourcentage de chaque tranche sur le total (0 partout si le total est nul).
 * Les pourcentages sont arrondis à 2 décimales (ex. 55,87 %), comme Acomba.
 * @param {Object} buckets
 * @param {number} total
 * @returns {Object}
 */
function bucketPercents(buckets, total) {
  const out = {};
  const t = Number(total) || 0;
  for (const k of Object.keys(buckets || {})) {
    out[k] = Math.abs(t) < 0.005 ? 0 : round2((Number(buckets[k]) || 0) / t * 100);
  }
  return out;
}

module.exports = {
  BASES,
  BASIS_LABELS,
  normalizeBasis,
  bucketDefs,
  agingDays,
  bucketForDays,
  classify,
  emptyBuckets,
  sumBuckets,
  bucketPercents,
};
