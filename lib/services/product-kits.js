/**
 * @file lib/services/product-kits.js
 * @description Produits assemblés (kits) — helpers SERVEUR (supabaseAdmin) autour des calculs
 *              purs de lib/utils/kitExpansion.js.
 *              - loadKits(client, codes): index { CODE: { code, description, components } } des
 *                kits parmi les codes donnés (fiche `is_kit = true` ET au moins une composante),
 *                composantes enrichies de leur fiche (description, unité, coûtant, stock, groupe).
 *                2 à 3 requêtes au total, quel que soit le nombre de lignes.
 *              - expandMaterialsWithKits(client, materials): lignes de BT/BL → lignes « stock »
 *                (kits remplacés par leurs composantes). Utilisé par TOUTES les sorties de stock
 *                (signature / envoi BT, signature / expédition / envoi BL).
 *              - expandQuantityMapWithKits(client, map): idem pour un dictionnaire { code: qté }
 *                (sync inventaire ↔ facture, déduction Varia, « Réservé »).
 *              - kitSummary(client, code): composantes enrichies + coûtant total + assemblable.
 *              Tolérance: si la migration n'est pas passée (table / colonne absente), aucun kit
 *              n'est reconnu et le comportement reste celui d'avant.
 * @version 1.0.0
 * @date 2026-12-15
 * @changelog
 *   1.0.0 - Version initiale (produits assemblés)
 */

import { supabaseAdmin as defaultClient } from '../supabaseAdmin';
import { indexKits, expandMaterials, expandQuantityMap, kitCost, kitAssemblable, kitKey } from '../utils/kitExpansion';

const COMPONENT_PRODUCT_COLS = 'product_id, description, unit, cost_price, selling_price, stock_qty, product_group, is_non_inventory, is_kit';

/** true si l'erreur Supabase veut dire « table ou colonne absente » (migration non appliquée). */
export function isMissingSchema(error) {
  if (!error) return false;
  const msg = String(error.message || '');
  return error.code === '42P01' || error.code === '42703' || error.code === 'PGRST204' || /does not exist|schema cache/i.test(msg);
}

const trimCode = (c) => (c == null ? '' : String(c).trim());

/**
 * Charge les kits parmi `codes` (codes exacts tels qu'écrits dans les documents).
 * @returns {Promise<object>} index de indexKits() ({} s'il n'y a aucun kit)
 */
export async function loadKits(client, codes) {
  const db = client || defaultClient;
  const wanted = [...new Set((codes || []).map(trimCode).filter(Boolean))];
  if (wanted.length === 0) return {};

  // 1. Fiches « produit assemblé » parmi les codes (lecture par lots de 200 pour les gros documents)
  const kitProducts = {};
  for (let i = 0; i < wanted.length; i += 200) {
    const { data, error } = await db
      .from('products')
      .select('product_id, description, unit, is_kit')
      .in('product_id', wanted.slice(i, i + 200))
      .eq('is_kit', true);
    if (error) {
      if (isMissingSchema(error)) return {};
      throw new Error(`Lecture des kits (products): ${error.message}`);
    }
    (data || []).forEach((p) => { kitProducts[kitKey(p.product_id)] = p; });
  }
  const kitCodes = Object.values(kitProducts).map((p) => p.product_id);
  if (kitCodes.length === 0) return {};

  // 2. Composantes de ces kits
  const { data: rows, error: compErr } = await db
    .from('product_kit_components')
    .select('id, kit_code, component_code, quantity, sort_order, notes')
    .in('kit_code', kitCodes)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  if (compErr) {
    if (isMissingSchema(compErr)) return {};
    throw new Error(`Lecture product_kit_components: ${compErr.message}`);
  }
  if (!rows || rows.length === 0) return {};

  // 3. Fiches des composantes (description, unité, coûtant, stock, groupe)
  const compCodes = [...new Set(rows.map((r) => trimCode(r.component_code)).filter(Boolean))];
  const products = {};
  for (let i = 0; i < compCodes.length; i += 200) {
    const { data, error } = await db
      .from('products')
      .select(COMPONENT_PRODUCT_COLS)
      .in('product_id', compCodes.slice(i, i + 200));
    if (error) throw new Error(`Lecture des composantes (products): ${error.message}`);
    (data || []).forEach((p) => { products[kitKey(p.product_id)] = p; });
  }

  const enriched = rows.map((r) => {
    const p = products[kitKey(r.component_code)] || {};
    return {
      ...r,
      component_code: trimCode(r.component_code),
      quantity: parseFloat(r.quantity) || 0,
      description: p.description || '',
      unit: p.unit || 'UN',
      cost_price: p.cost_price != null ? parseFloat(p.cost_price) : 0,
      selling_price: p.selling_price != null ? parseFloat(p.selling_price) : 0,
      stock_qty: p.stock_qty != null ? parseFloat(p.stock_qty) : 0,
      product_group: p.product_group || '',
      is_non_inventory: !!p.is_non_inventory,
      exists: !!p.product_id,
    };
  });

  return indexKits(enriched, kitProducts);
}

/**
 * Lignes de matériaux d'un BT/BL → lignes pour la sortie de stock (kits remplacés par
 * leurs composantes). Sans kit dans le document, renvoie la liste d'origine telle quelle.
 * @returns {Promise<{ lines: Array, expanded: Array, kits: object }>}
 */
export async function expandMaterialsWithKits(client, materials) {
  const list = Array.isArray(materials) ? materials : [];
  const codes = list.map((m) => m?.product_id || m?.product_code).filter(Boolean);
  const kits = await loadKits(client, codes);
  if (Object.keys(kits).length === 0) return { lines: list, expanded: [], kits };
  const { lines, expanded } = expandMaterials(list, kits);
  if (expanded.length > 0) {
    console.log('🧩 Kits remplacés par leurs composantes:', expanded.map((e) => `${e.kit_code} ×${e.quantity} (${e.components} comp.)`).join(', '));
  }
  return { lines, expanded, kits };
}

/** Dictionnaire { code: quantité } → même dictionnaire, kits remplacés par leurs composantes. */
export async function expandQuantityMapWithKits(client, map) {
  const kits = await loadKits(client, Object.keys(map || {}));
  if (Object.keys(kits).length === 0) return map || {};
  return expandQuantityMap(map, kits);
}

/**
 * Fiche complète d'un kit pour l'onglet « Composantes » de l'Inventaire.
 * Lit les composantes même si la case « Produit assemblé » est décochée (les données
 * restent; elles ne servent qu'une fois la case cochée).
 */
export async function kitSummary(client, kitCode) {
  const db = client || defaultClient;
  const code = trimCode(kitCode);
  if (!code) return { kit_code: '', is_kit: false, components: [], total_cost: 0, assemblable: null, limiting: null };

  const { data: product, error: prodErr } = await db
    .from('products')
    .select('product_id, description, unit, cost_price, selling_price, is_kit')
    .eq('product_id', code)
    .maybeSingle();
  if (prodErr && !isMissingSchema(prodErr)) throw new Error(`Lecture du produit: ${prodErr.message}`);

  const { data: rows, error } = await db
    .from('product_kit_components')
    .select('id, kit_code, component_code, quantity, sort_order, notes, created_at')
    .eq('kit_code', code)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) {
    if (isMissingSchema(error)) {
      return { kit_code: code, is_kit: !!product?.is_kit, components: [], total_cost: 0, assemblable: null, limiting: null, migration_missing: true };
    }
    throw new Error(`Lecture product_kit_components: ${error.message}`);
  }

  const compCodes = [...new Set((rows || []).map((r) => trimCode(r.component_code)).filter(Boolean))];
  const products = {};
  if (compCodes.length > 0) {
    const { data, error: pErr } = await db.from('products').select(COMPONENT_PRODUCT_COLS).in('product_id', compCodes);
    if (pErr) throw new Error(`Lecture des composantes: ${pErr.message}`);
    (data || []).forEach((p) => { products[kitKey(p.product_id)] = p; });
  }

  const components = (rows || []).map((r) => {
    const p = products[kitKey(r.component_code)] || {};
    return {
      id: r.id,
      kit_code: r.kit_code,
      component_code: trimCode(r.component_code),
      quantity: parseFloat(r.quantity) || 0,
      sort_order: r.sort_order ?? 0,
      notes: r.notes || '',
      description: p.description || '',
      unit: p.unit || 'UN',
      cost_price: p.cost_price != null ? parseFloat(p.cost_price) : 0,
      selling_price: p.selling_price != null ? parseFloat(p.selling_price) : 0,
      stock_qty: p.stock_qty != null ? parseFloat(p.stock_qty) : 0,
      is_non_inventory: !!p.is_non_inventory,
      exists: !!p.product_id,
    };
  });

  const { quantity: assemblable, limiting } = kitAssemblable(components);
  return {
    kit_code: code,
    kit: product || null,
    is_kit: !!product?.is_kit,
    components,
    total_cost: kitCost(components),
    assemblable,
    limiting,
  };
}

/** Kits qui utilisent un produit donné comme composante (section « Composante des kits »). */
export async function kitsUsingComponent(client, componentCode) {
  const db = client || defaultClient;
  const code = trimCode(componentCode);
  if (!code) return [];
  const { data, error } = await db
    .from('product_kit_components')
    .select('id, kit_code, quantity')
    .eq('component_code', code);
  if (error) {
    if (isMissingSchema(error)) return [];
    throw new Error(`Lecture product_kit_components: ${error.message}`);
  }
  if (!data || data.length === 0) return [];
  const kitCodes = [...new Set(data.map((r) => trimCode(r.kit_code)))];
  const { data: prods } = await db.from('products').select('product_id, description, is_kit').in('product_id', kitCodes);
  const byCode = {};
  (prods || []).forEach((p) => { byCode[kitKey(p.product_id)] = p; });
  return data.map((r) => ({
    id: r.id,
    kit_code: trimCode(r.kit_code),
    quantity: parseFloat(r.quantity) || 0,
    description: byCode[kitKey(r.kit_code)]?.description || '',
    is_kit: !!byCode[kitKey(r.kit_code)]?.is_kit,
  }));
}
