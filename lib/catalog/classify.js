/**
 * @file lib/catalog/classify.js
 * @description Classement automatique d'un produit: catégorie + marque suggérées.
 *              Module pur (aucun accès à la base), utilisé pour les suggestions de
 *              l'interface. Le même classement existe en SQL (scripts/catalog-sql.mjs)
 *              pour le remplissage initial et le rapport.
 *              - Catégorie: mot-clé de la description, sinon ancien groupe; les anciens
 *                groupes fourre-tout ne sont jamais classés en bloc.
 *              - Confiance: 'high' (mot-clé et ancien groupe d'accord), 'medium'
 *                (un seul des deux), 'low' (ils se contredisent), 'none' (rien trouvé).
 *              - Marque: nommée dans la description, sinon préfixe du code.
 * @version 1.0.0
 * @date 2026-11-28
 * @changelog
 *   1.0.0 - Version initiale
 */
import { UNCLASSIFIED } from './taxonomy.js';
import {
  KEYWORD_RULES, GROUP_DEFAULTS, MIXED_GROUPS,
  BRAND_KEYWORDS, BRAND_PREFIXES, AMBIGUOUS_CODE,
} from './rules.js';

const compile = (list) => list.map(([value, pattern]) => [value, new RegExp(pattern)]);
const KEYWORDS = compile(KEYWORD_RULES);
const BRANDS_TEXT = compile(BRAND_KEYWORDS);
const BRANDS_CODE = compile(BRAND_PREFIXES);
const AMBIGUOUS = new RegExp(AMBIGUOUS_CODE);

/** MAJUSCULES sans accents (même transformation que le SQL). */
export function normalizeText(text) {
  return String(text || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

const top = (slug) => String(slug || '').split('/')[0];

export function suggestCategory({ description, legacyGroup } = {}) {
  const text = normalizeText(description);
  const group = String(legacyGroup || '').trim();
  const byKeyword = (KEYWORDS.find(([, re]) => re.test(text)) || [])[0] || null;
  const byGroup = GROUP_DEFAULTS[group] || null;
  const mixed = MIXED_GROUPS.includes(group) || !group;

  if (byKeyword && byGroup) {
    return top(byKeyword) === top(byGroup)
      ? { category: byKeyword, confidence: 'high', source: 'keyword+group' }
      : { category: byKeyword, confidence: 'low', source: 'conflict', alternative: byGroup };
  }
  if (byKeyword) return { category: byKeyword, confidence: 'medium', source: 'keyword' };
  if (byGroup && !mixed) return { category: byGroup, confidence: 'medium', source: 'group' };
  return { category: UNCLASSIFIED, confidence: 'none', source: 'none' };
}

export function suggestManufacturer({ code, description } = {}) {
  const text = normalizeText(description);
  const sku = normalizeText(code).replace(/\s+/g, '');
  const byText = (BRANDS_TEXT.find(([, re]) => re.test(text)) || [])[0] || null;
  if (byText) return { manufacturer: byText, confidence: 'high', source: 'description' };
  if (AMBIGUOUS.test(sku)) return { manufacturer: null, confidence: 'none', source: 'ambiguous-code' };
  const byCode = (BRANDS_CODE.find(([, re]) => re.test(sku)) || [])[0] || null;
  if (byCode) return { manufacturer: byCode, confidence: 'medium', source: 'code' };
  return { manufacturer: null, confidence: 'none', source: 'none' };
}

export function classifyProduct(product = {}) {
  return {
    ...suggestCategory({ description: product.description, legacyGroup: product.product_group ?? product.legacy_group }),
    brand: suggestManufacturer({ code: product.product_id, description: product.description }),
  };
}
