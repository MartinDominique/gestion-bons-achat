/**
 * @file app/api/inventory/reservations/route.js
 * @description API serveur pour calculer les quantités "En commande" (AF) et "Réservé" (BT/BL non signés)
 *              par product_id, ainsi que le détail des documents qui réservent chaque item.
 *              Utilise supabaseAdmin pour bypass RLS (notamment sur work_order_materials).
 * @version 1.5.0
 * @date 2026-12-15
 * @changelog
 *   1.5.0 - Produits assemblés (kits): un kit sur un BT/BL brouillon réserve ses composantes
 *           (qté kit × qté par kit), détail `via_kit`; le kit garde aussi sa propre ligne « Réservé »
 *   1.4.1 - `export const revalidate = 0`: avec `force-dynamic` seul, Next.js 14 exécutait la route mais servait ses 6 lectures Supabase depuis le Data Cache (figé depuis des semaines, survit aux déploiements) → « En commande +0 », « Réservé −0 » (OSTWCCJF, ACH-2612-006). Voir lib/supabaseFetch.js
 *   1.4.0 - Fix « En commande » qui ne baissait pas à la réception (CA812C1024D, ACH-2610-012):
 *           la quantité comptait TOUTE la ligne d'AF tant que l'AF restait ouvert (une autre
 *           ligne en attente). Désormais: commandé − reçu par AF (supplier_purchase_receipts),
 *           règle unique dans lib/utils/onOrder.js. `?code=` montre aussi reçu/restant.
 *   1.3.0 - `details[].linked_po_id` (BA lié du BT/BL) pour que le BCC puisse exclure
 *           les réservations faites pour le MÊME BA (un BL brouillon du dossier en cours
 *           ne rend pas le stock indisponible pour ce client) et déduire les autres.
 *   1.2.0 - Fix "Réservé -0" sur un BT brouillon valide (BT-2026-207 / JBX884):
 *           - `export const dynamic = 'force-dynamic'`: sans cette directive, Next.js 14
 *             traite une route GET() sans paramètre comme STATIQUE et sert la réponse
 *             calculée au moment du déploiement Vercel. "En commande" et "Réservé"
 *             restaient donc figés jusqu'au déploiement suivant.
 *           - Erreurs Supabase vérifiées sur chaque requête (avant: `data` null ignoré
 *             en silence => "succès" avec zéro réservation pour tous les produits).
 *             Une requête en erreur => HTTP 500 + message explicite.
 *           - Lecture paginée (1000 lignes/page) des matériaux BT/BL et des AF: plus de
 *             coupure silencieuse au plafond "max rows" de Supabase.
 *           - Clés produit normalisées (trim) pour correspondre à la fiche inventaire.
 *           - `?code=XXX` (diagnostic): retourne aussi les lignes brutes trouvées
 *             pour ce code (BT/BL/AF) afin de vérifier sans passer par le SQL.
 *   1.1.0 - Fix "En commande" à +0: inclut désormais le statut `in_order`
 *           (libellé "En commande") en plus de `ordered`/`partial`. Un AF placé
 *           mais non reçu doit compter dans la quantité "En commande" de l'inventaire.
 *   1.0.0 - Version initiale
 *           Consolide le calcul précédemment fait côté client dans InventoryManager.loadQuantities().
 *           Raison: work_order_materials a RLS SELECT qui bloque les lectures client-side.
 */

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../../lib/supabaseAdmin';
import {
  ON_ORDER_STATUSES,
  ON_ORDER_PURCHASE_COLUMNS,
  ON_ORDER_RECEIPT_COLUMNS,
  listOnOrderLines,
} from '../../../../lib/utils/onOrder';
import { loadKits } from '../../../../lib/services/product-kits';
import { kitKey } from '../../../../lib/utils/kitExpansion';

// OBLIGATOIRE: sans cette directive, Next.js 14 met en cache statique une route
// GET() sans paramètre et sert à jamais la réponse calculée au déploiement.
export const dynamic = 'force-dynamic';
// OBLIGATOIRE aussi: sans revalidate = 0, Next.js 14 met en cache (pour toujours) les lectures
// Supabase d'une route GET seule, même avec force-dynamic (voir lib/supabaseFetch.js).
export const revalidate = 0;

const PAGE_SIZE = 1000;

/**
 * Lit toutes les lignes d'une requête Supabase par pages de PAGE_SIZE.
 * `buildQuery` doit retourner une nouvelle requête (non exécutée) à chaque appel.
 * Lance une erreur explicite si Supabase répond en erreur.
 */
async function fetchAll(label, buildQuery) {
  const rows = [];
  let from = 0;
  for (;;) {
    const { data, error } = await buildQuery().range(from, from + PAGE_SIZE - 1);
    if (error) {
      throw new Error(`${label}: ${error.message}`);
    }
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }
  return rows;
}

const keyOf = (value) => {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  return s.length > 0 ? s : null;
};

export async function GET(request) {
  try {
    const debugCode = keyOf(new URL(request.url).searchParams.get('code'));
    const debugCodeUpper = debugCode ? debugCode.toUpperCase() : null;
    const debugRows = debugCode ? { work_orders: [], delivery_notes: [], supplier_purchases: [] } : null;
    const matchesDebug = (pid) => debugCodeUpper && pid && String(pid).toUpperCase() === debugCodeUpper;

    const quantities = {}; // { product_id: { onOrder, reserved } }
    const details = {};    // { product_id: [{ type, id, number, status, client, quantity }] }

    const ensureQty = (pid) => {
      if (!quantities[pid]) quantities[pid] = { onOrder: 0, reserved: 0 };
    };
    const addDetail = (pid, entry) => {
      if (!details[pid]) details[pid] = [];
      details[pid].push(entry);
    };

    // 1. En commande: AF placé mais non (entièrement) reçu (items en JSONB).
    //    Inclut `in_order` (libellé "En commande"), `ordered` (Commandé) et
    //    `partial` (réception partielle). Exclut draft/received/cancelled.
    //    Par ligne: quantité commandée − quantité déjà reçue sur cet AF
    //    (supplier_purchase_receipts.items_received). Règle: lib/utils/onOrder.js.
    const afPurchases = await fetchAll('supplier_purchases', () =>
      supabaseAdmin
        .from('supplier_purchases')
        .select(ON_ORDER_PURCHASE_COLUMNS)
        .in('status', ON_ORDER_STATUSES)
        .order('id', { ascending: true })
    );

    const afIds = afPurchases.map(p => p.id).filter(id => id !== null && id !== undefined);
    const afReceipts = afIds.length === 0 ? [] : await fetchAll('supplier_purchase_receipts', () =>
      supabaseAdmin
        .from('supplier_purchase_receipts')
        .select(`id, ${ON_ORDER_RECEIPT_COLUMNS}`)
        .in('supplier_purchase_id', afIds)
        .order('id', { ascending: true })
    );

    listOnOrderLines(afPurchases, afReceipts).forEach(line => {
      ensureQty(line.key);
      quantities[line.key].onOrder += line.remaining;
      if (matchesDebug(line.key)) {
        debugRows.supplier_purchases.push({
          purchase_number: line.purchaseNumber,
          status: line.status,
          product_id: line.item.product_id ?? null,
          product_code: line.item.product_code ?? line.item.code ?? null,
          quantity: line.item.quantity,
          received: line.received,
          remaining: line.remaining,
        });
      }
    });

    // 2. Réservé BT: matériaux dans BT draft ou ready_for_signature
    //    (statuts signés/envoyés = stock déjà décrémenté via complete-signature)
    const workOrders = await fetchAll('work_orders', () =>
      supabaseAdmin
        .from('work_orders')
        .select('id, bt_number, status, linked_po_id, client:clients(name, company)')
        .in('status', ['draft', 'ready_for_signature'])
        .order('id', { ascending: true })
    );

    if (workOrders.length > 0) {
      const woMap = Object.fromEntries(workOrders.map(wo => [wo.id, wo]));
      const woIds = workOrders.map(wo => wo.id);
      const woMaterials = await fetchAll('work_order_materials', () =>
        supabaseAdmin
          .from('work_order_materials')
          .select('id, work_order_id, product_id, product_code, quantity')
          .in('work_order_id', woIds)
          .order('id', { ascending: true })
      );

      woMaterials.forEach(m => {
        // Fallback product_code: WorkOrderForm normalise product_id à NULL
        // pour les codes non-UUID/non-number (voir WorkOrderForm.js:1135-1159).
        // Le SKU texte ("CI71") est alors gardé uniquement dans product_code.
        const pid = keyOf(m.product_id) || keyOf(m.product_code);
        if (!pid) return;
        const qty = parseFloat(m.quantity) || 0;
        ensureQty(pid);
        quantities[pid].reserved += qty;

        const wo = woMap[m.work_order_id];
        addDetail(pid, {
          type: 'BT',
          id: m.work_order_id,
          number: wo?.bt_number || '?',
          status: wo?.status || '?',
          client: wo?.client?.company || wo?.client?.name || '—',
          quantity: qty,
          linked_po_id: wo?.linked_po_id ?? null,
        });
        if (matchesDebug(pid)) {
          debugRows.work_orders.push({
            bt_number: wo?.bt_number || '?',
            status: wo?.status || '?',
            product_id: m.product_id,
            product_code: m.product_code,
            quantity: qty,
          });
        }
      });
    }

    // 3. Réservé BL: matériaux dans BL draft ou ready_for_signature
    const deliveryNotes = await fetchAll('delivery_notes', () =>
      supabaseAdmin
        .from('delivery_notes')
        .select('id, bl_number, status, linked_po_id, client_name, client:clients(name, company)')
        .in('status', ['draft', 'ready_for_signature'])
        .order('id', { ascending: true })
    );

    if (deliveryNotes.length > 0) {
      const blMap = Object.fromEntries(deliveryNotes.map(bl => [bl.id, bl]));
      const blIds = deliveryNotes.map(bl => bl.id);
      const blMaterials = await fetchAll('delivery_note_materials', () =>
        supabaseAdmin
          .from('delivery_note_materials')
          .select('id, delivery_note_id, product_id, product_code, quantity')
          .in('delivery_note_id', blIds)
          .order('id', { ascending: true })
      );

      blMaterials.forEach(m => {
        const pid = keyOf(m.product_id) || keyOf(m.product_code);
        if (!pid) return;
        const qty = parseFloat(m.quantity) || 0;
        ensureQty(pid);
        quantities[pid].reserved += qty;

        const bl = blMap[m.delivery_note_id];
        addDetail(pid, {
          type: 'BL',
          id: m.delivery_note_id,
          number: bl?.bl_number || '?',
          status: bl?.status || '?',
          client: bl?.client?.company || bl?.client?.name || bl?.client_name || '—',
          quantity: qty,
          linked_po_id: bl?.linked_po_id ?? null,
        });
        if (matchesDebug(pid)) {
          debugRows.delivery_notes.push({
            bl_number: bl?.bl_number || '?',
            status: bl?.status || '?',
            product_id: m.product_id,
            product_code: m.product_code,
            quantity: qty,
          });
        }
      });
    }

    // 4. Produits assemblés (kits): un kit réservé sur un BT/BL réserve ses COMPOSANTES
    //    (le stock sortira sur elles à la signature). Le kit garde sa ligne (information).
    const reservedCodes = Object.keys(quantities).filter(pid => quantities[pid].reserved !== 0);
    const kits = await loadKits(supabaseAdmin, reservedCodes);
    reservedCodes.forEach(pid => {
      const kit = kits[kitKey(pid)];
      if (!kit) return;
      const kitReserved = quantities[pid].reserved;
      kit.components.forEach(c => {
        const comp = keyOf(c.component_code);
        if (!comp) return;
        ensureQty(comp);
        quantities[comp].reserved = Math.round((quantities[comp].reserved + kitReserved * c.quantity) * 10000) / 10000;
        (details[pid] || []).forEach(d => addDetail(comp, {
          ...d,
          quantity: Math.round(d.quantity * c.quantity * 10000) / 10000,
          via_kit: kit.code,
        }));
      });
    });

    const payload = { success: true, quantities, details, computed_at: new Date().toISOString() };
    if (debugCode) {
      payload.debug = {
        code: debugCode,
        quantities: quantities[debugCode] || quantities[debugCodeUpper] || { onOrder: 0, reserved: 0 },
        rows: debugRows,
      };
    }

    return NextResponse.json(payload, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  } catch (error) {
    console.error('Erreur API reservations:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Erreur interne' },
      { status: 500 }
    );
  }
}
