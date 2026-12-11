/**
 * @file app/api/items-to-adjust/apply/route.js
 * @description Applique les quantités COMPTÉES de la liste « À Ajuster » (POST).
 *              Pour chaque article: relit la fiche produit (le stock a pu bouger
 *              depuis l'affichage), calcule l'écart compté − en main
 *              (lib/utils/adjustList.js), met à jour products.stock_qty (écriture
 *              confirmée par .select()), enregistre un mouvement d'inventaire
 *              reference_type 'adjustment' (IN si ajout, OUT si retrait, N° AJ-AAMMJJ-nnn,
 *              note avec la provenance), puis retire la ligne de la liste.
 *              Écart nul = article compté juste: aucun mouvement, ligne retirée.
 *              Un article en erreur (fiche introuvable, écriture refusée) RESTE dans la
 *              liste et est signalé; les autres sont traités quand même.
 *              Côté serveur (supabaseAdmin): l'écriture du stock ne dépend pas des RLS
 *              du navigateur.
 * @version 1.0.0
 * @date 2026-12-11
 * @changelog
 *   1.0.0 - Version initiale (liste « À Ajuster »)
 */

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../../lib/supabaseAdmin';
import {
  computeAdjustment,
  adjustmentNote,
  adjustmentReference,
} from '../../../../lib/utils/adjustList';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * POST /api/items-to-adjust/apply
 * Body: { items: [{ id, counted_quantity }] }
 * → { success, results: [{ id, product_code, status: 'adjusted'|'unchanged'|'error',
 *                          previous, target, delta, movement_saved, error }],
 *     adjusted, unchanged, errors }
 */
export async function POST(request) {
  try {
    const body = await request.json();
    const requested = Array.isArray(body?.items) ? body.items : [];
    if (requested.length === 0) {
      return NextResponse.json({ success: false, error: 'Aucun article à appliquer' }, { status: 400 });
    }

    const ids = requested.map((r) => r?.id).filter(Boolean);
    const { data: rows, error: rowsErr } = await supabaseAdmin
      .from('items_to_adjust')
      .select('*')
      .in('id', ids);
    if (rowsErr) throw new Error(`items_to_adjust: ${rowsErr.message}`);

    const rowById = new Map((rows || []).map((r) => [r.id, r]));
    const results = [];
    const reference = adjustmentReference();

    for (const req of requested) {
      const row = rowById.get(req?.id);
      if (!row) {
        results.push({ id: req?.id, product_code: null, status: 'error', error: 'Article déjà retiré de la liste' });
        continue;
      }
      const code = String(row.product_code || '').trim();
      const counted = parseFloat(String(req.counted_quantity ?? '').replace(',', '.'));
      if (!Number.isFinite(counted) || counted < 0) {
        results.push({ id: row.id, product_code: code, status: 'error', error: 'Quantité comptée invalide' });
        continue;
      }

      try {
        // Relire la fiche juste avant d'écrire (un autre appareil a pu la changer)
        const { data: product, error: prodErr } = await supabaseAdmin
          .from('products')
          .select('product_id, description, unit, stock_qty, cost_price, product_group')
          .eq('product_id', code)
          .maybeSingle();
        if (prodErr) throw new Error(prodErr.message);
        if (!product) throw new Error(`Produit ${code} introuvable dans l'inventaire`);

        const adj = computeAdjustment(product.stock_qty, counted);

        let movementSaved = false;
        if (adj.delta !== 0) {
          // .select() confirme qu'une ligne a réellement été modifiée
          const { data: updated, error: updErr } = await supabaseAdmin
            .from('products')
            .update({ stock_qty: adj.target })
            .eq('product_id', code)
            .select('product_id');
          if (updErr || !updated || updated.length === 0) {
            throw new Error(updErr ? updErr.message : 'aucune ligne modifiée (stock non mis à jour)');
          }

          const unitCost = parseFloat(product.cost_price) || 0;
          const { error: movErr } = await supabaseAdmin.from('inventory_movements').insert({
            product_id: code,
            product_description: product.description || row.description || '',
            product_group: product.product_group || '',
            unit: product.unit || row.unit || '',
            movement_type: adj.direction,
            quantity: Math.abs(adj.delta),
            unit_cost: unitCost,
            total_cost: Math.abs(adj.delta) * unitCost,
            reference_type: 'adjustment',
            reference_id: null,
            reference_number: reference,
            notes: adjustmentNote({
              current: adj.current,
              target: adj.target,
              sourceType: row.source_type,
              sourceNumber: row.source_number,
              notes: row.notes,
            }),
            created_at: new Date().toISOString(),
          });
          if (movErr) console.error(`Mouvement non enregistré pour ${code}:`, movErr.message);
          movementSaved = !movErr;
        }

        // Stock à jour (ou déjà juste): la ligne quitte la liste
        const { error: delErr } = await supabaseAdmin.from('items_to_adjust').delete().eq('id', row.id);
        if (delErr) console.error(`Ligne non retirée pour ${code}:`, delErr.message);

        results.push({
          id: row.id,
          product_code: code,
          description: product.description || row.description || '',
          unit: product.unit || row.unit || '',
          status: adj.delta !== 0 ? 'adjusted' : 'unchanged',
          previous: adj.current,
          target: adj.target,
          delta: adj.delta,
          movement_saved: movementSaved,
          removed: !delErr,
        });
      } catch (e) {
        console.error(`Erreur ajustement ${code}:`, e);
        results.push({ id: row.id, product_code: code, status: 'error', error: e.message });
      }
    }

    const adjusted = results.filter((r) => r.status === 'adjusted').length;
    const unchanged = results.filter((r) => r.status === 'unchanged').length;
    const errors = results.filter((r) => r.status === 'error').length;

    return NextResponse.json({ success: errors === 0, results, adjusted, unchanged, errors, reference });
  } catch (err) {
    console.error('Erreur POST /api/items-to-adjust/apply:', err);
    return NextResponse.json({ success: false, error: `Erreur serveur: ${err.message}` }, { status: 500 });
  }
}
