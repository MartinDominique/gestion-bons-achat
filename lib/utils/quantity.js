/**
 * @file lib/utils/quantity.js
 * @description Règle unique « quantité entière ou décimale » selon l'unité du produit.
 *              - Unités qui se comptent (Un, Bte, Rl, Pqt, ou unité vide) → quantité ENTIÈRE
 *              - Toute autre unité (M, Pi, Po, Kg, Lb, L, H, Ln, ...) → décimales permises
 *              - BT/BL et Soumissions: une décimale sur une unité comptée demande une CONFIRMATION
 *                (jamais un refus); AF: la saisie suit l'unité de la ligne
 *              - Utilisé par BT/BL (MaterialSelector), Soumissions et Achats fournisseurs
 *              Pour changer la règle d'une unité: modifier WHOLE_UNITS, rien d'autre.
 * @version 1.0.0
 * @date 2026-11-29
 * @changelog
 *   1.0.0 - Version initiale
 */

// Unités qui se vendent seulement en nombre entier (comparaison en majuscules, sans accents)
export const WHOLE_UNITS = ['', 'UN', 'UNITE', 'U', 'PCS', 'PC', 'EA', 'CH', 'BTE', 'RL', 'PQT', 'PAQ'];

const normalizeUnit = (unit) =>
  String(unit ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\./g, '')
    .trim()
    .toUpperCase();

/** Vrai si l'unité accepte une quantité décimale (2,5 m). Faux pour « Un » et les autres unités comptées. */
export function allowsDecimals(unit) {
  return !WHOLE_UNITS.includes(normalizeUnit(unit));
}

/** Vrai si la quantité est acceptable pour cette unité (signe ignoré: un crédit négatif est permis). */
export function isQuantityAllowed(quantity, unit) {
  const qty = Number(quantity);
  if (!Number.isFinite(qty)) return false;
  return allowsDecimals(unit) || Number.isInteger(qty);
}

/**
 * Message à afficher si la quantité n'est pas permise pour l'unité, sinon null.
 * Ex.: quantityError(2.5, 'UN') → « Ce produit se vend à l'unité (UN): ... »
 */
export function quantityError(quantity, unit) {
  if (isQuantityAllowed(quantity, unit)) return null;
  const label = String(unit ?? '').trim() || 'Un';
  return `Ce produit se vend à l'unité (${label}): entrez une quantité entière, sans décimale.`;
}

/**
 * Dans un document de vente (BT/BL, Soumission): une décimale sur un produit vendu à l'unité
 * est presque toujours une erreur de frappe, mais pas toujours (rail DIN coupé, km de
 * déplacement encore en « UN »). On DEMANDE donc au lieu de refuser.
 * Retourne true si la quantité est permise ou si l'utilisateur la confirme.
 */
export function confirmQuantity(quantity, unit) {
  const message = quantityError(quantity, unit);
  if (!message) return true;
  if (typeof window === 'undefined') return true;
  return window.confirm(
    `${message}\n\nQuantité saisie: ${quantity}\n\nOK = garder cette quantité quand même.\nAnnuler = corriger.\n\n(Si ce produit se vend vraiment en fraction, changez son unité dans l'Inventaire: M, Pi, Kg...)`
  );
}

/** Attribut `step` d'un champ quantité selon l'unité. */
export function quantityStep(unit) {
  return allowsDecimals(unit) ? 'any' : '1';
}

/** Lit une quantité saisie selon l'unité: décimale si permise, sinon partie entière. NaN si illisible. */
export function parseQuantity(value, unit) {
  const text = String(value ?? '').replace(',', '.');
  return allowsDecimals(unit) ? parseFloat(text) : parseInt(text, 10);
}
