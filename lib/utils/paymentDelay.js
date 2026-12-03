/**
 * @file lib/utils/paymentDelay.js
 * @description Retard d'une facture À UNE DATE DONNÉE (source unique, pure, testée).
 *              - L'état de compte calcule le retard à la DATE DU RELEVÉ (document envoyé
 *                au client); la saisie d'un paiement et l'historique des paiements le
 *                calculent à la DATE DU PAIEMENT (quand l'argent a réellement été reçu,
 *                même si le paiement est entré en différé).
 *              - Toutes les dates sont des chaînes YYYY-MM-DD: aucun fuseau horaire,
 *                aucun décalage d'un jour en soirée.
 *              - Intérêt simple: solde × taux annuel × jours / 365 (même formule que le relevé).
 *              Fichier CommonJS (module.exports) comme paymentTerms.js: utilisable par
 *              `import` (composants) et par `require` (services, routes API).
 * @version 1.0.0
 * @date 2026-12-03
 * @changelog
 *   1.0.0 - Version initiale (retard à la date du paiement — demande Martin 2026-12-03)
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** YYYY-MM-DD valide ? */
function isYmd(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.trim());
}

/** Date (YYYY-MM-DD) → nombre de jours depuis l'époque, à midi UTC (sans fuseau). */
function dayNumber(ymd) {
  if (!isYmd(ymd)) return null;
  const [y, m, d] = ymd.trim().split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d, 12) / DAY_MS);
}

/**
 * Nombre de jours de `from` à `to` (positif si `to` est après `from`).
 * @param {string} from YYYY-MM-DD
 * @param {string} to YYYY-MM-DD
 * @returns {number|null} null si une date est invalide
 */
function daysBetween(from, to) {
  const a = dayNumber(from);
  const b = dayNumber(to);
  if (a === null || b === null) return null;
  return b - a;
}

/**
 * Jours de retard d'une facture à une date donnée (0 si pas encore échue ou date inconnue).
 * @param {string} dueDate échéance YYYY-MM-DD
 * @param {string} onDate date de référence YYYY-MM-DD (relevé OU paiement)
 * @returns {number}
 */
function daysLate(dueDate, onDate) {
  const d = daysBetween(dueDate, onDate);
  return d !== null && d > 0 ? d : 0;
}

/**
 * Intérêt simple de retard pour un nombre de jours.
 * @param {number} balance solde dû
 * @param {number} days jours de retard
 * @param {number} annualRatePct taux annuel en %
 * @returns {number} arrondi au cent
 */
function interestForDays(balance, days, annualRatePct) {
  const b = Number(balance) || 0;
  const r = Number(annualRatePct) || 0;
  if (!(days > 0) || r <= 0 || b <= 0) return 0;
  return Math.round(b * (r / 100) * (days / 365) * 100) / 100;
}

/**
 * Situation d'un paiement (ou d'une date quelconque) par rapport à l'échéance.
 * @param {string} dueDate YYYY-MM-DD
 * @param {string} onDate YYYY-MM-DD (date du paiement)
 * @returns {{days:number|null, late:number, early:number, status:'late'|'on_time'|'early'|'unknown'}}
 *   days = jours signés (positif = après l'échéance), late = jours de retard,
 *   early = jours d'avance
 */
function paymentDelay(dueDate, onDate) {
  const days = daysBetween(dueDate, onDate);
  if (days === null) return { days: null, late: 0, early: 0, status: 'unknown' };
  if (days > 0) return { days, late: days, early: 0, status: 'late' };
  if (days < 0) return { days, late: 0, early: -days, status: 'early' };
  return { days: 0, late: 0, early: 0, status: 'on_time' };
}

/**
 * Libellé court pour l'historique: « reçu 23 j après l'échéance », « reçu à l'échéance »,
 * « reçu 5 j avant l'échéance », ou '' si inconnu.
 * @param {string} dueDate
 * @param {string} onDate
 * @returns {string}
 */
function delayLabel(dueDate, onDate) {
  const d = paymentDelay(dueDate, onDate);
  if (d.status === 'late') return `reçu ${d.late} j après l'échéance`;
  if (d.status === 'early') return `reçu ${d.early} j avant l'échéance`;
  if (d.status === 'on_time') return 'reçu le jour de l\'échéance';
  return '';
}

module.exports = {
  isYmd,
  daysBetween,
  daysLate,
  interestForDays,
  paymentDelay,
  delayLabel,
};
