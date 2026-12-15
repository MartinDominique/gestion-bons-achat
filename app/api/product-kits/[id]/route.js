/**
 * @file app/api/product-kits/[id]/route.js
 * @description Une composante de kit individuelle (table product_kit_components).
 *              - PUT { quantity?, notes?, sort_order? } → modifie la quantité par kit / la note
 *              - DELETE → retire la composante du kit (les produits ne sont jamais touchés)
 *              Les deux renvoient la fiche du kit recalculée (coûtant total, assemblable).
 * @version 1.0.0
 * @date 2026-12-15
 * @changelog
 *   1.0.0 - Version initiale (produits assemblés)
 */

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../../lib/supabaseAdmin';
import { kitSummary } from '../../../../lib/services/product-kits';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const fail = (error, status = 400) => NextResponse.json({ success: false, error }, { status });

export async function PUT(request, { params }) {
  try {
    const { id } = params;
    const body = await request.json();
    const updates = { updated_at: new Date().toISOString() };

    if (body.quantity !== undefined) {
      const q = parseFloat(body.quantity);
      if (!(q > 0)) return fail('La quantité par kit doit être supérieure à 0.');
      updates.quantity = q;
    }
    if (body.notes !== undefined) {
      updates.notes = typeof body.notes === 'string' && body.notes.trim() ? body.notes.trim() : null;
    }
    if (body.sort_order !== undefined) {
      const s = parseInt(body.sort_order, 10);
      if (Number.isFinite(s)) updates.sort_order = s;
    }

    const { data, error } = await supabaseAdmin
      .from('product_kit_components')
      .update(updates)
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    if (!data) return fail('Composante introuvable.', 404);

    const summary = await kitSummary(supabaseAdmin, data.kit_code);
    return NextResponse.json({ success: true, data, ...summary });
  } catch (error) {
    console.error('Erreur PUT product-kits/[id]:', error);
    return fail(error.message || 'Erreur interne', 500);
  }
}

export async function DELETE(request, { params }) {
  try {
    const { id } = params;
    const { data, error } = await supabaseAdmin
      .from('product_kit_components')
      .delete()
      .eq('id', id)
      .select('id, kit_code, component_code')
      .maybeSingle();
    if (error) throw error;
    if (!data) return fail('Composante introuvable (déjà retirée ?).', 404);

    const summary = await kitSummary(supabaseAdmin, data.kit_code);
    return NextResponse.json({ success: true, data, ...summary });
  } catch (error) {
    console.error('Erreur DELETE product-kits/[id]:', error);
    return fail(error.message || 'Erreur interne', 500);
  }
}
