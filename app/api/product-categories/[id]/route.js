/**
 * @file app/api/product-categories/[id]/route.js
 * @description Renommer une catégorie de produits (Paramètres → Catégories).
 *              - PUT { name } → change seulement le nom affiché. Le slug (repère interne
 *                des règles de classement) et le rattachement des produits ne bougent pas.
 * @version 1.0.0
 * @date 2026-11-28
 * @changelog
 *   1.0.0 - Version initiale
 */
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../../lib/supabaseAdmin';

export const dynamic = 'force-dynamic';

const fail = (message, status = 400, details) =>
  NextResponse.json({ success: false, error: message, ...(details ? { details } : {}) }, { status });

export async function PUT(request, { params }) {
  try {
    const id = parseInt(params.id, 10);
    if (!Number.isInteger(id)) return fail('Catégorie invalide.');
    const body = await request.json();
    const name = String(body?.name || '').trim();
    if (!name) return fail('Le nom ne peut pas être vide.');
    if (name.length > 80) return fail('Le nom est trop long (80 caractères maximum).');

    const { data, error } = await supabaseAdmin
      .from('product_categories')
      .update({ name, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('id, parent_id, name, slug, sort_order, active');
    if (error) throw error;
    if (!data || data.length === 0) return fail('Catégorie introuvable.', 404);

    return NextResponse.json({ success: true, data: data[0] });
  } catch (error) {
    console.error('Erreur renommage catégorie:', error);
    return fail('Erreur lors du renommage de la catégorie.', 500, error.message);
  }
}
