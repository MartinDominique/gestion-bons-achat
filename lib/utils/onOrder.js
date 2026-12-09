/**
 * @file lib/utils/onOrder.js
 * @description Règle unique « En commande » (quantité d'un produit encore attendue des fournisseurs).
 *              - Seuls les AF actifs comptent: `in_order` (En commande), `ordered` (Commandé),
 *                `partial` (réception partielle). Jamais draft / received / cancelled.
 *              - Pour chaque ligne d'AF: en commande = quantité commandée − quantité déjà reçue
 *                sur CET AF (supplier_purchase_receipts.items_received), jamais négatif.
 *                Avant (bug CA812C1024D, 2026-12-09): toute la quantité commandée restait
 *                « en commande » tant qu'une seule ligne de l'AF n'était pas reçue.
 *              - Clé produit = product_id, sinon product_code / code (trim), comme les routes API.
 *              Utilisé par /api/inventory/reservations, /api/items-to-order,
 *              SupplierPurchaseServices.searchProducts et SoumissionsManager (Modifier l'article).
 * @version 1.0.0
 * @date 2026-12-09
 * @changelog
 *   1.0.0 - Version initiale
 */

/** Statuts d'AF dont les lignes comptent dans « En commande ». */
export const ON_ORDER_STATUSES = ['in_order', 'ordered', 'partial'];

/** Colonnes à lire pour calculer « En commande » (AF et réceptions). */
export const ON_ORDER_PURCHASE_COLUMNS = 'id, purchase_number, items, status';
export const ON_ORDER_RECEIPT_COLUMNS = 'supplier_purchase_id, items_received';

/** Clé produit normalisée (trim), ou null si vide. */
export const productKeyOf = (value) => {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  return s.length > 0 ? s : null;
};

/** Clé produit d'une ligne d'AF ou de réception: product_id, sinon product_code, sinon code. */
export const purchaseItemKey = (item) =>
  productKeyOf(item?.product_id) || productKeyOf(item?.product_code) || productKeyOf(item?.code);

/**
 * Quantité déjà reçue par AF et par produit.
 * @param {Array<{supplier_purchase_id: any, items_received: Array}>} receipts
 * @returns {Map<string, Map<string, number>>} purchaseId → (clé produit → reçu)
 */
export function buildReceivedByPurchase(receipts) {
  const received = new Map();
  (receipts || []).forEach((receipt) => {
    const purchaseId = String(receipt?.supplier_purchase_id ?? '');
    if (!purchaseId) return;
    if (!received.has(purchaseId)) received.set(purchaseId, new Map());
    const byProduct = received.get(purchaseId);
    (Array.isArray(receipt.items_received) ? receipt.items_received : []).forEach((ri) => {
      const key = purchaseItemKey(ri);
      if (!key) return;
      byProduct.set(key, (byProduct.get(key) || 0) + (parseFloat(ri.quantity_received) || 0));
    });
  });
  return received;
}

/**
 * Lignes d'AF encore attendues: une entrée par ligne d'AF active dont il reste à recevoir.
 * @param {Array<{id: any, purchase_number?: string, items: Array, status: string}>} purchases
 * @param {Array} receipts  Lignes de supplier_purchase_receipts (tous AF ou seulement ceux passés)
 * @returns {Array<{key: string, purchaseId: string, purchaseNumber: string|null, status: string,
 *                  ordered: number, received: number, remaining: number, item: object}>}
 */
export function listOnOrderLines(purchases, receipts) {
  const receivedByPurchase = buildReceivedByPurchase(receipts);
  const lines = [];
  (purchases || []).forEach((purchase) => {
    if (!purchase || !ON_ORDER_STATUSES.includes(purchase.status)) return;
    const purchaseId = String(purchase.id ?? '');
    const byProduct = receivedByPurchase.get(purchaseId) || new Map();
    // La quantité reçue est partagée entre les lignes d'un même produit sur le même AF
    // (cas rare d'un produit en double sur un AF): on la consomme ligne par ligne.
    const consumed = new Map();
    (Array.isArray(purchase.items) ? purchase.items : []).forEach((item) => {
      const key = purchaseItemKey(item);
      if (!key) return;
      const ordered = parseFloat(item.quantity) || 0;
      const available = (byProduct.get(key) || 0) - (consumed.get(key) || 0);
      const received = Math.max(0, Math.min(ordered, available));
      consumed.set(key, (consumed.get(key) || 0) + received);
      lines.push({
        key,
        purchaseId,
        purchaseNumber: purchase.purchase_number ?? null,
        status: purchase.status,
        ordered,
        received,
        remaining: Math.max(0, ordered - received),
        item,
      });
    });
  });
  return lines;
}

/**
 * Quantité « En commande » par clé produit (somme des restes à recevoir des AF actifs).
 * @returns {Map<string, number>}
 */
export function buildOnOrderMap(purchases, receipts) {
  const map = new Map();
  listOnOrderLines(purchases, receipts).forEach((line) => {
    if (line.remaining <= 0) return;
    map.set(line.key, (map.get(line.key) || 0) + line.remaining);
  });
  return map;
}

/**
 * Charge les AF actifs et leurs réceptions avec un client Supabase (anon ou admin) et
 * retourne la Map « En commande ». Pour les routes API paginées, préférer buildOnOrderMap
 * avec des lignes lues par fetchAll.
 * @param {object} supabase  Client Supabase
 * @returns {Promise<Map<string, number>>}
 */
export async function loadOnOrderMap(supabase) {
  const { data: purchases, error: purchasesError } = await supabase
    .from('supplier_purchases')
    .select(ON_ORDER_PURCHASE_COLUMNS)
    .in('status', ON_ORDER_STATUSES);
  if (purchasesError) throw purchasesError;

  const ids = (purchases || []).map((p) => p.id).filter((id) => id !== null && id !== undefined);
  let receipts = [];
  if (ids.length > 0) {
    const { data, error: receiptsError } = await supabase
      .from('supplier_purchase_receipts')
      .select(ON_ORDER_RECEIPT_COLUMNS)
      .in('supplier_purchase_id', ids);
    if (receiptsError) throw receiptsError;
    receipts = data || [];
  }
  return buildOnOrderMap(purchases || [], receipts);
}
