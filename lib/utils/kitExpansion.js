/**
 * @file lib/utils/kitExpansion.js
 * @description Produits assemblés (kits) — calculs PURS, sans base de données, testés.
 *              Un kit est une fiche produit dont la vente consomme d'autres produits de
 *              l'inventaire (ses composantes). Partout où du stock sort (signature BT/BL,
 *              expédition, facture, déduction « Varia ») ou se réserve (BT/BL brouillons),
 *              la ligne du kit est REMPLACÉE par ses composantes:
 *                quantité composante = quantité du kit × quantité par kit
 *              Le kit lui-même n'a pas de stock: aucun mouvement n'est créé pour son code.
 *              Un seul niveau (une composante n'est jamais un kit): aucune récursion.
 *              - indexKits(): dictionnaire { CODE: kit } tolérant (trim + casse ignorée)
 *              - expandQuantityMap(): { code: qté } → { code: qté } sans kits
 *              - expandMaterials(): lignes de matériaux → lignes « stock » sans kits
 *              - kitCost() / kitAssemblable(): coûtant total et quantité assemblable
 * @version 1.0.0
 * @date 2026-12-15
 * @changelog
 *   1.0.0 - Version initiale (produits assemblés)
 */

const round4 = (n) => Math.round((parseFloat(n) || 0) * 10000) / 10000;

/** Clé de recherche d'un code produit: trim + majuscules (le code lui-même n'est jamais réécrit). */
export function kitKey(code) {
  if (code == null) return '';
  return String(code).trim().toUpperCase();
}

/**
 * Construit l'index des kits à partir de lignes { kit_code, component_code, quantity, ... }.
 * @param {Array} rows  lignes de product_kit_components (enrichies ou non de la fiche composante)
 * @param {object} [kitProducts]  { CODE: fiche du kit } (description, unit…) — optionnel
 * @returns {object} { CODE: { code, description, components: [{ component_code, quantity, ... }] } }
 */
export function indexKits(rows, kitProducts = {}) {
  const kits = {};
  (rows || []).forEach((r) => {
    const key = kitKey(r.kit_code);
    const comp = String(r.component_code ?? '').trim();
    const qty = parseFloat(r.quantity);
    if (!key || !comp || !(qty > 0)) return;
    if (!kits[key]) {
      const prod = kitProducts[key] || {};
      kits[key] = { code: String(r.kit_code).trim(), description: prod.description || '', components: [] };
    }
    kits[key].components.push({ ...r, component_code: comp, quantity: qty });
  });
  return kits;
}

export function isKitCode(code, kits) {
  const key = kitKey(code);
  return !!(key && kits && kits[key] && kits[key].components.length > 0);
}

/**
 * Remplace les kits d'un dictionnaire { code: quantité } par leurs composantes.
 * Les codes qui ne sont pas des kits sont conservés tels quels; les quantités d'un même
 * code (composante partagée par 2 kits, ou aussi vendue seule) s'additionnent.
 */
export function expandQuantityMap(map, kits) {
  const out = {};
  const add = (code, qty) => {
    const k = String(code ?? '').trim();
    if (!k) return;
    out[k] = round4((out[k] || 0) + (parseFloat(qty) || 0));
  };
  Object.entries(map || {}).forEach(([code, qty]) => {
    const kit = kits && kits[kitKey(code)];
    if (kit && kit.components.length > 0) {
      kit.components.forEach((c) => add(c.component_code, (parseFloat(qty) || 0) * c.quantity));
    } else {
      add(code, qty);
    }
  });
  return out;
}

/**
 * Remplace, dans une liste de matériaux de BT/BL, chaque ligne de kit par les lignes de ses
 * composantes (prêtes pour la sortie de stock: product_id, quantity, unit_price = coûtant,
 * product.{description, unit, product_group}). Les lignes ordinaires sont renvoyées telles quelles.
 * Une quantité négative (crédit) sur le kit donne des quantités négatives sur les composantes.
 *
 * @param {Array} materials  lignes { product_id, product_code, quantity, ... }
 * @param {object} kits      index de indexKits() dont les composantes portent description/unit/cost_price/product_group
 * @returns {{ lines: Array, expanded: Array<{ kit_code, quantity, components: number }> }}
 */
export function expandMaterials(materials, kits) {
  const lines = [];
  const expanded = [];
  (materials || []).forEach((m) => {
    const code = m?.product_id || m?.product_code;
    const kit = code && kits ? kits[kitKey(code)] : null;
    const kitQty = parseFloat(m?.quantity) || 0;
    if (!kit || kit.components.length === 0 || kitQty === 0) {
      lines.push(m);
      return;
    }
    kit.components.forEach((c) => {
      lines.push({
        product_id: c.component_code,
        product_code: c.component_code,
        description: c.description || '',
        unit: c.unit || 'UN',
        quantity: round4(kitQty * c.quantity),
        unit_price: parseFloat(c.cost_price) || 0,
        show_price: false,
        notes: null,
        product: {
          product_id: c.component_code,
          description: c.description || '',
          unit: c.unit || 'UN',
          product_group: c.product_group || '',
          stock_qty: c.stock_qty,
          cost_price: c.cost_price,
        },
        from_kit: true,
        kit_code: kit.code,
        kit_quantity: kitQty,
        kit_note: ` · kit ${kit.code} ×${kitQty}`,
      });
    });
    expanded.push({ kit_code: kit.code, quantity: kitQty, components: kit.components.length });
  });
  return { lines, expanded };
}

/** Coûtant d'UN kit = somme (quantité par kit × coûtant de la composante), arrondi au cent. */
export function kitCost(components) {
  const total = (components || []).reduce(
    (sum, c) => sum + (parseFloat(c.quantity) || 0) * (parseFloat(c.cost_price) || 0),
    0
  );
  return Math.round(total * 100) / 100;
}

/**
 * Quantité de kits assemblables avec le stock en main des composantes
 * = min( ⌊en main / quantité par kit⌋ ), et la composante qui limite.
 * @returns {{ quantity: number|null, limiting: string|null }}  null si aucune composante
 */
export function kitAssemblable(components) {
  const list = (components || []).filter((c) => (parseFloat(c.quantity) || 0) > 0);
  if (list.length === 0) return { quantity: null, limiting: null };
  let best = null;
  let limiting = null;
  list.forEach((c) => {
    const stock = parseFloat(c.stock_qty);
    const n = Math.max(0, Math.floor((Number.isFinite(stock) ? stock : 0) / c.quantity));
    if (best === null || n < best) {
      best = n;
      limiting = c.component_code;
    }
  });
  return { quantity: best, limiting };
}
