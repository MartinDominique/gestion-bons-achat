/**
 * @file app/api/product-kits/apply-cost/route.js
 * @description Écrit, sur la fiche d'un produit assemblé, le coûtant calculé depuis ses
 *              composantes (somme qté par kit × coûtant de chaque composante).
 *              - POST { kit_code } → products.cost_price du kit = coûtant total, avec décalage
 *                de l'historique des prix (buildPriceShiftUpdates → « Hist. Prix »).
 *                Le VENDANT n'est jamais touché (décision commerciale de Martin).
 *                Aucun mouvement d'inventaire (un changement de prix seul n'en crée pas).
 * @version 1.0.0
 * @date 2026-12-15
 * @changelog
 *   1.0.0 - Version initiale (produits assemblés)
 */

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../../lib/supabaseAdmin';
import { kitSummary } from '../../../../lib/services/product-kits';
import { buildPriceShiftUpdates } from '../../../../lib/utils/priceShift';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const fail = (error, status = 400) => NextResponse.json({ success: false, error }, { status });

export async function POST(request) {
  try {
    const body = await request.json();
    const kit_code = String(body.kit_code ?? '').trim();
    if (!kit_code) return fail('Code du kit requis.');

    const summary = await kitSummary(supabaseAdmin, kit_code);
    if (!summary.kit) return fail(`Produit « ${kit_code} » introuvable.`, 404);
    if (summary.components.length === 0) return fail('Ce kit n\'a aucune composante: rien à calculer.');
    const missing = summary.components.filter((c) => !c.exists);
    if (missing.length > 0) {
      return fail(`Composante(s) introuvable(s) dans l'inventaire: ${missing.map((c) => c.component_code).join(', ')}. Retirez-les ou corrigez-les d'abord.`, 409);
    }

    const { data: product, error: pErr } = await supabaseAdmin
      .from('products')
      .select('*')
      .eq('product_id', kit_code)
      .single();
    if (pErr || !product) return fail('Fiche du kit introuvable.', 404);

    const previous = parseFloat(product.cost_price) || 0;
    const updates = buildPriceShiftUpdates(product, { cost_price: summary.total_cost });
    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ success: true, changed: false, cost_price: previous, ...summary });
    }

    const { data: updated, error } = await supabaseAdmin
      .from('products')
      .update(updates)
      .eq('product_id', kit_code)
      .select('product_id, cost_price');
    if (error) throw error;
    if (!updated || updated.length === 0) return fail('Coûtant NON mis à jour (aucune ligne modifiée).', 500);

    return NextResponse.json({
      success: true,
      changed: true,
      previous_cost: previous,
      cost_price: parseFloat(updated[0].cost_price) || 0,
      ...summary,
    });
  } catch (error) {
    console.error('Erreur POST product-kits/apply-cost:', error);
    return fail(error.message || 'Erreur interne', 500);
  }
}
