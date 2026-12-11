/**
 * @file lib/utils/adjustList.js
 * @description Liste « À Ajuster » (Inventaire): règles PURES, partagées par l'écran
 *              (components/adjust-list/AdjustListManager.js) et le serveur
 *              (app/api/items-to-adjust/apply/route.js).
 *              - parseCountedQuantity(): lit la quantité COMPTÉE tapée (virgule acceptée,
 *                jamais négative; NaN si illisible)
 *              - computeAdjustment(): écart = compté − en main, sens IN / OUT, cible ≥ 0
 *              - summarizeAdjustments(): résumé d'un lot (à ajuster / inchangés / + / −)
 *              - adjustmentNote(): note du mouvement d'inventaire (provenance incluse)
 *              - adjustmentReference(): N° de référence « AJ-AAMMJJ-nnn » du mouvement
 *              - sourceLabel(): libellé court d'une provenance (BT, BL, Soum., AF, Inventaire)
 *              Aucune dépendance: testé par lib/utils/adjustList.test.js (npm test).
 * @version 1.0.0
 * @date 2026-12-11
 * @changelog
 *   1.0.0 - Version initiale (liste « À Ajuster »)
 */

export const SOURCE_TYPES = ['work_order', 'delivery_note', 'submission', 'supplier_purchase', 'inventory', 'manual'];

const SOURCE_LABELS = {
  work_order: 'BT',
  delivery_note: 'BL',
  submission: 'Soumission',
  supplier_purchase: 'AF',
  inventory: 'Inventaire',
  manual: 'Manuel',
};

const toNumber = (v) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

const round4 = (n) => Math.round(n * 10000) / 10000;

/**
 * Lit une quantité comptée saisie par l'utilisateur.
 * « 12 », « 12,5 », « 12.5 » → nombre; vide, « abc », « -3 » → NaN (une quantité en main
 * ne peut pas être négative: le stock cible est toujours ≥ 0).
 */
export function parseCountedQuantity(text) {
  const clean = String(text ?? '').replace(',', '.').trim();
  if (!clean) return NaN;
  if (!/^\d*\.?\d*$/.test(clean)) return NaN;
  const n = parseFloat(clean);
  return Number.isFinite(n) ? n : NaN;
}

/**
 * Écart à appliquer pour passer du stock actuel à la quantité comptée.
 * Retourne { current, target, delta, direction } où direction = 'IN' (ajout), 'OUT'
 * (retrait) ou null (aucun changement). La cible n'est jamais sous 0.
 */
export function computeAdjustment(currentStock, countedQuantity) {
  const current = toNumber(currentStock);
  const counted = Number.isFinite(countedQuantity) ? Math.max(0, countedQuantity) : current;
  const target = round4(counted);
  const delta = round4(target - current);
  return {
    current: round4(current),
    target,
    delta,
    direction: delta > 0 ? 'IN' : delta < 0 ? 'OUT' : null,
  };
}

/**
 * Résumé d'un lot d'ajustements: rows = [{ current, counted }].
 * → { total, changed, unchanged, increases, decreases, totalIn, totalOut }
 */
export function summarizeAdjustments(rows) {
  const summary = { total: 0, changed: 0, unchanged: 0, increases: 0, decreases: 0, totalIn: 0, totalOut: 0 };
  for (const row of rows || []) {
    const adj = computeAdjustment(row.current, row.counted);
    summary.total += 1;
    if (adj.delta === 0) {
      summary.unchanged += 1;
    } else {
      summary.changed += 1;
      if (adj.delta > 0) {
        summary.increases += 1;
        summary.totalIn = round4(summary.totalIn + adj.delta);
      } else {
        summary.decreases += 1;
        summary.totalOut = round4(summary.totalOut + Math.abs(adj.delta));
      }
    }
  }
  return summary;
}

/** Libellé court d'une provenance: « BT BT-2612-004 », « Inventaire », « Soumission S-2612-010 »... */
export function sourceLabel(sourceType, sourceNumber) {
  const type = SOURCE_LABELS[sourceType] || SOURCE_LABELS.manual;
  const number = String(sourceNumber ?? '').trim();
  if (!number) return type;
  // Le numéro porte déjà le préfixe (BT-..., BL-...): on évite « BT BT-2612-004 »
  if (number.toUpperCase().startsWith(type.toUpperCase())) return number;
  return `${type} ${number}`;
}

/** Note du mouvement d'inventaire créé par la liste « À Ajuster ». */
export function adjustmentNote({ current, target, sourceType, sourceNumber, notes } = {}) {
  const parts = [`Liste À ajuster: compté ${formatQty(target)} (était ${formatQty(current)})`];
  if (sourceType && sourceType !== 'manual') parts.push(`depuis ${sourceLabel(sourceType, sourceNumber)}`);
  const extra = String(notes ?? '').trim();
  if (extra) parts.push(extra);
  return parts.join(' · ');
}

/** N° de référence du mouvement: AJ-AAMMJJ-nnn (nnn aléatoire, comme RD-… de la Réception directe). */
export function adjustmentReference(date = new Date(), random = Math.random()) {
  const ymd = date.toISOString().slice(2, 10).replace(/-/g, '');
  const n = String(Math.floor(Math.max(0, Math.min(0.999999, random)) * 1000)).padStart(3, '0');
  return `AJ-${ymd}-${n}`;
}

/** Quantité en format fr-CA (jusqu'à 4 décimales), sans dépendre d'Intl côté serveur. */
export function formatQty(n) {
  const v = toNumber(n);
  const text = Number.isInteger(v) ? String(v) : String(round4(v));
  return text.replace('.', ',');
}
