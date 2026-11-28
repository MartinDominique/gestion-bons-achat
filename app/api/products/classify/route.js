/**
 * @file app/api/products/classify/route.js
 * @description Classement des produits, un ou plusieurs à la fois (page « À classer »
 *              de l'Inventaire et fiche produit).
 *              - POST { codes: [...], category_id?, manufacturer_id?, accept? }
 *                · category_id      → même catégorie pour tous les codes
 *                · manufacturer_id  → même marque (null = retirer la marque)
 *                · accept: 'suggestion' | 'alt' → chaque produit prend SA propre suggestion
 *                  (mot-clé ou ancien groupe); ceux qui n'en ont pas sont laissés tels quels
 *              Un produit dont la catégorie est choisie ici passe à category_status 'manuel':
 *              le classement automatique ne le touchera plus.
 * @version 1.0.0
 * @date 2026-11-28
 * @changelog
 *   1.0.0 - Version initiale
 */
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../../lib/supabaseAdmin';

export const dynamic = 'force-dynamic';

const MAX_CODES = 1000;
const fail = (message, status = 400, details) =>
  NextResponse.json({ success: false, error: message, ...(details ? { details } : {}) }, { status });

const chunks = (list, size) => {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
};

export async function POST(request) {
  try {
    const body = await request.json();
    const codes = [...new Set((Array.isArray(body?.codes) ? body.codes : []).filter((c) => typeof c === 'string' && c !== ''))];
    if (codes.length === 0) return fail('Aucun produit sélectionné.');
    if (codes.length > MAX_CODES) return fail(`Trop de produits à la fois (${MAX_CODES} maximum).`);

    const hasCategory = body.category_id != null && body.category_id !== '';
    const hasBrand = Object.prototype.hasOwnProperty.call(body, 'manufacturer_id');
    const accept = body.accept === 'suggestion' || body.accept === 'alt' ? body.accept : null;
    if (!hasCategory && !hasBrand && !accept) return fail('Rien à modifier: choisissez une catégorie ou une marque.');

    const patch = {};
    if (hasCategory) {
      const categoryId = parseInt(body.category_id, 10);
      const { data: cat, error } = await supabaseAdmin
        .from('product_categories').select('id, slug').eq('id', categoryId).maybeSingle();
      if (error) throw error;
      if (!cat) return fail('Catégorie introuvable.', 404);
      patch.category_id = cat.id;
      // « À classer » choisi à la main: le produit reste dans la liste à classer
      patch.category_status = cat.slug === 'a-classer' ? 'a_valider' : 'manuel';
      patch.category_suggestion_id = null;
      patch.category_alt_id = null;
    }
    if (hasBrand) {
      if (body.manufacturer_id == null || body.manufacturer_id === '') {
        patch.manufacturer_id = null;
      } else {
        const brandId = parseInt(body.manufacturer_id, 10);
        const { data: brand, error } = await supabaseAdmin
          .from('manufacturers').select('id').eq('id', brandId).maybeSingle();
        if (error) throw error;
        if (!brand) return fail('Marque introuvable.', 404);
        patch.manufacturer_id = brand.id;
      }
    }

    const updated = [];

    // 1. Même valeur pour tous
    if (Object.keys(patch).length > 0) {
      for (const part of chunks(codes, 100)) {
        const { data, error } = await supabaseAdmin
          .from('products').update(patch).in('product_id', part).select('*');
        if (error) throw error;
        updated.push(...(data || []));
      }
    }

    // 2. Chaque produit prend sa propre suggestion
    let skipped = 0;
    if (accept && !hasCategory) {
      const column = accept === 'alt' ? 'category_alt_id' : 'category_suggestion_id';
      const byCategory = new Map();
      for (const part of chunks(codes, 100)) {
        const { data, error } = await supabaseAdmin
          .from('products').select(`product_id, ${column}`).in('product_id', part);
        if (error) throw error;
        (data || []).forEach((row) => {
          const target = row[column];
          if (target == null) { skipped += 1; return; }
          if (!byCategory.has(target)) byCategory.set(target, []);
          byCategory.get(target).push(row.product_id);
        });
      }
      for (const [categoryId, list] of byCategory) {
        for (const part of chunks(list, 100)) {
          const { data, error } = await supabaseAdmin
            .from('products')
            .update({ category_id: categoryId, category_status: 'manuel', category_suggestion_id: null, category_alt_id: null })
            .in('product_id', part)
            .select('*');
          if (error) throw error;
          (data || []).forEach((row) => {
            const i = updated.findIndex((u) => u.product_id === row.product_id);
            if (i >= 0) updated[i] = row; else updated.push(row);
          });
        }
      }
    }

    return NextResponse.json({
      success: true,
      data: updated.map((row) => ({ ...row, _source: 'products' })),
      updated: updated.length,
      skipped,
    });
  } catch (error) {
    console.error('Erreur classement produits:', error);
    return fail('Erreur lors du classement des produits.', 500, error.message);
  }
}
