/**
 * @file app/api/products/bulk-delete/route.js
 * @description Suppression de plusieurs fiches produit à la fois (Inventaire → « À classer »).
 *              - POST { codes: [...] }                → VÉRIFICATION seulement: dit lesquels peuvent
 *                                                       être supprimés et lesquels sont gardés, et pourquoi
 *              - POST { codes: [...], confirm: true } → supprime ceux qui peuvent l'être
 *              RÈGLE: un produit n'est supprimé en lot que s'il n'a JAMAIS servi:
 *                stock à 0, aucun mouvement d'inventaire, aucune ligne de BT / BL / BA,
 *                absent des AF, soumissions, factures et dispositions de panneau,
 *                pas en attente dans « À commander ».
 *              Un produit qui a servi est gardé (il se supprime un à la fois depuis sa fiche,
 *              avec la vérification détaillée de /api/products/delete).
 *              Chaque fiche supprimée est d'abord copiée dans `deleted_products` (corbeille).
 * @version 1.0.0
 * @date 2026-11-28
 * @changelog
 *   1.0.0 - Version initiale
 */
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../../lib/supabaseAdmin';
import { deleteSpecForCode } from '../../../../lib/services/panel-specs';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MAX_CODES = 500;
const fail = (message, status = 400, details) =>
  NextResponse.json({ success: false, error: message, ...(details ? { details } : {}) }, { status });

const norm = (code) => String(code ?? '').trim().toUpperCase();
const chunks = (list, size) => {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
};

/** Codes (parmi `codes`) présents dans une colonne texte d'une table. */
async function codesInColumn(table, column, codes, extra) {
  const found = new Set();
  for (const part of chunks(codes, 100)) {
    for (let from = 0; ; from += 1000) {
      let query = supabaseAdmin.from(table).select(column).in(column, part).range(from, from + 999);
      if (extra) query = extra(query);
      const { data, error } = await query;
      if (error) throw new Error(`${table}.${column}: ${error.message}`);
      (data || []).forEach((row) => found.add(norm(row[column])));
      if (!data || data.length < 1000) break;
    }
  }
  return found;
}

/** Codes cités dans une colonne JSONB (tableau de lignes) d'une table, lue en entier par pages. */
async function codesInJson(table, column, wanted, { optional = false, pageSize = 500 } = {}) {
  const found = new Set();
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabaseAdmin
      .from(table).select(`id, ${column}`).order('id', { ascending: true }).range(from, from + pageSize - 1);
    if (error) {
      if (optional) return found;
      throw new Error(`${table}.${column}: ${error.message}`);
    }
    (data || []).forEach((row) => {
      const lines = Array.isArray(row[column]) ? row[column] : [];
      lines.forEach((line) => {
        [line?.product_id, line?.product_code, line?.code, line?.detail].forEach((value) => {
          const key = norm(value);
          if (key && wanted.has(key)) found.add(key);
        });
      });
    });
    if (!data || data.length < pageSize) break;
  }
  return found;
}

async function analyse(codes) {
  // Fiches visées
  const products = [];
  for (const part of chunks(codes, 100)) {
    const { data, error } = await supabaseAdmin.from('products').select('*').in('product_id', part);
    if (error) throw new Error(`products: ${error.message}`);
    products.push(...(data || []));
  }
  const exact = products.map((p) => p.product_id);
  const wanted = new Set(exact.map(norm));

  const [movements, btById, btByCode, blById, blByCode, poItems, toOrder, purchases, submissions, invoiceLines, invoiceJobe, layouts] =
    await Promise.all([
      codesInColumn('inventory_movements', 'product_id', exact),
      codesInColumn('work_order_materials', 'product_id', exact),
      codesInColumn('work_order_materials', 'product_code', exact),
      codesInColumn('delivery_note_materials', 'product_id', exact),
      codesInColumn('delivery_note_materials', 'product_code', exact),
      codesInColumn('client_po_items', 'product_id', exact),
      codesInColumn('items_to_order', 'product_code', exact, (q) => q.eq('status', 'pending')),
      codesInJson('supplier_purchases', 'items', wanted),
      codesInJson('submissions', 'items', wanted),
      codesInJson('invoices', 'line_items', wanted),
      codesInJson('invoices', 'jobe_detail_items', wanted, { optional: true }),
      codesInJson('panel_layouts', 'items', wanted, { optional: true }),
    ]);

  const reasonsFor = (p) => {
    const key = norm(p.product_id);
    const reasons = [];
    const stock = parseFloat(p.stock_qty) || 0;
    if (stock !== 0) reasons.push(`en main: ${stock}`);
    if (movements.has(key)) reasons.push('mouvements d\'inventaire');
    if (btById.has(key) || btByCode.has(key)) reasons.push('bon de travail');
    if (blById.has(key) || blByCode.has(key)) reasons.push('bon de livraison');
    if (poItems.has(key)) reasons.push('BA client');
    if (purchases.has(key)) reasons.push('achat fournisseur');
    if (submissions.has(key)) reasons.push('soumission');
    if (invoiceLines.has(key) || invoiceJobe.has(key)) reasons.push('facture');
    if (layouts.has(key)) reasons.push('panneau virtuel');
    if (toOrder.has(key)) reasons.push('à commander');
    return reasons;
  };

  const deletable = [];
  const kept = [];
  products.forEach((p) => {
    const reasons = reasonsFor(p);
    if (reasons.length === 0) deletable.push(p);
    else kept.push({ product_id: p.product_id, description: p.description, reasons });
  });
  const missing = codes.filter((c) => !exact.includes(c));
  return { deletable, kept, missing };
}

export async function POST(request) {
  try {
    const body = await request.json();
    const codes = [...new Set((Array.isArray(body?.codes) ? body.codes : []).filter((c) => typeof c === 'string' && c !== ''))];
    if (codes.length === 0) return fail('Aucun produit sélectionné.');
    if (codes.length > MAX_CODES) return fail(`Trop de produits à la fois (${MAX_CODES} maximum).`);

    const { deletable, kept, missing } = await analyse(codes);
    const summary = {
      deletable: deletable.map((p) => ({ product_id: p.product_id, description: p.description })),
      kept,
      missing,
    };

    if (body.confirm !== true) {
      return NextResponse.json({ success: true, confirmed: false, data: summary });
    }

    // ----- Suppression confirmée -----
    const deletedBy = typeof body.deleted_by === 'string' ? body.deleted_by.slice(0, 80) : null;
    const deletedCodes = [];
    for (const part of chunks(deletable, 100)) {
      // 1. Copie dans la corbeille AVANT de supprimer; pas de copie = pas de suppression
      const { error: archiveErr } = await supabaseAdmin.from('deleted_products').insert(
        part.map((p) => ({
          product_id: p.product_id,
          description: p.description,
          data: p,
          reason: 'Suppression en lot (Inventaire, « À classer »)',
          deleted_by: deletedBy,
        }))
      );
      if (archiveErr) throw new Error(`Copie de sécurité impossible, rien de plus n'a été supprimé: ${archiveErr.message}`);

      const { data, error } = await supabaseAdmin
        .from('products').delete().in('product_id', part.map((p) => p.product_id)).select('product_id');
      if (error) throw new Error(`products: ${error.message}`);
      deletedCodes.push(...(data || []).map((row) => row.product_id));
    }

    // 2. Liens « As » et fiches Panneau virtuel devenus orphelins (best-effort)
    for (const part of chunks(deletedCodes, 100)) {
      for (const column of ['parent_code', 'child_code']) {
        const { error } = await supabaseAdmin.from('product_associations').delete().in(column, part);
        if (error) console.error(`Nettoyage product_associations.${column}:`, error.message);
      }
      const { data: specs, error: specErr } = await supabaseAdmin
        .from('panel_specs').select('product_code').in('product_code', part);
      if (specErr) console.error('Lecture panel_specs:', specErr.message);
      for (const spec of specs || []) {
        try { await deleteSpecForCode(spec.product_code); } catch (e) { console.error('Nettoyage panel_specs:', e.message || e); }
      }
    }

    console.log(`🗑️ Suppression en lot: ${deletedCodes.length} produit(s) supprimé(s), ${kept.length} gardé(s)`);
    return NextResponse.json({
      success: true,
      confirmed: true,
      data: { ...summary, deleted: deletedCodes },
    });
  } catch (error) {
    console.error('Erreur suppression en lot:', error);
    return fail('Erreur lors de la suppression des produits.', 500, error.message);
  }
}
