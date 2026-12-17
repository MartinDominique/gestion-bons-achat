/**
 * @file lib/utils/costDate.js
 * @description Date de mise à jour du coûtant d'un produit (affichage interne, jamais client):
 *              - formatCostDate(): date → « AA/MM » (26/12 = décembre 2026), fuseau du Québec
 *              - costTrend(): sens du dernier changement de coûtant de la fiche
 *                ('up' si le coûtant a monté, 'down' s'il a baissé, null sinon)
 *              - costTrendTitle(): infobulle « Coûtant 12,26 $ · avant: 11,80 $ (26 nov. 2026) »
 *              Pur, sans dépendance: testé dans costDate.test.js.
 * @version 1.0.0
 * @date 2026-12-17
 * @changelog
 *   1.0.0 - Version initiale
 */

const TIME_ZONE = 'America/Toronto';

/**
 * Formate une date en « AA/MM » (ex. 2026-12-17 → « 26/12 »).
 * @param {string|Date|null|undefined} value - ISO ou Date
 * @returns {string|null} « AA/MM » ou null si vide / invalide
 */
export function formatCostDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: '2-digit', month: '2-digit', timeZone: TIME_ZONE,
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  if (!year || !month) return null;
  return `${year}/${month}`;
}

/**
 * Date longue pour l'infobulle (ex. « 26 nov. 2026 »).
 * @param {string|Date|null|undefined} value
 * @returns {string|null}
 */
export function formatCostDateLong(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('fr-CA', {
    year: 'numeric', month: 'short', day: 'numeric', timeZone: TIME_ZONE,
  });
}

function toNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Sens du dernier changement de coûtant: coûtant actuel vs coûtant précédent (cost_price_1st).
 * @param {number|string|null} costPrice - coûtant actuel
 * @param {number|string|null} previousCostPrice - coûtant précédent (cost_price_1st)
 * @returns {'up'|'down'|null} null si pas d'historique ou prix égaux
 */
export function costTrend(costPrice, previousCostPrice) {
  const current = toNumber(costPrice);
  const previous = toNumber(previousCostPrice);
  if (current === null || previous === null) return null;
  if (Math.abs(current - previous) < 0.005) return null;
  return current > previous ? 'up' : 'down';
}

function formatMoney(value) {
  const n = toNumber(value);
  if (n === null) return '—';
  return n.toLocaleString('fr-CA', { style: 'currency', currency: 'CAD' });
}

/**
 * Texte de l'infobulle du badge.
 * @param {{ cost_price?: any, cost_price_1st?: any, cost_price_updated_at?: any }} product
 * @returns {string}
 */
export function costTrendTitle(product) {
  if (!product) return '';
  const trend = costTrend(product.cost_price, product.cost_price_1st);
  const when = formatCostDateLong(product.cost_price_updated_at);
  const head = `Coûtant ${formatMoney(product.cost_price)}`;
  const parts = [];
  if (trend) parts.push(`avant: ${formatMoney(product.cost_price_1st)}`);
  if (when) parts.push(`mis à jour le ${when}`);
  if (parts.length === 0) return `${head} · aucune mise à jour enregistrée`;
  return `${head} · ${parts.join(' · ')}`;
}
