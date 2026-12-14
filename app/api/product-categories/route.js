/**
 * @file app/api/product-categories/route.js
 * @description Catégories de produits à 2 niveaux.
 *              - GET → liste complète (niveau 1 + niveau 2) avec le nombre de produits
 *                de chaque catégorie, et le nombre de produits « à classer »
 *              Les catégories se renomment dans Paramètres (PUT /api/product-categories/[id]).
 *              Pas d'ajout ni de suppression ici (décision Martin, 2026-11-28).
 * @version 1.0.1
 * @date 2026-12-14
 * @changelog
 *   1.0.1 - `export const revalidate = 0` (avec force-dynamic): sans lui, Next.js 14 mettait en cache pour toujours les lectures Supabase d'une route GET seule
 *   1.0.0 - Version initiale
 */
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseAdmin';

export const dynamic = 'force-dynamic';
// OBLIGATOIRE aussi: sans revalidate = 0, Next.js 14 met en cache (pour toujours) les lectures
// Supabase d'une route GET seule, même avec force-dynamic (voir lib/supabaseFetch.js).
export const revalidate = 0;

const fail = (message, status = 500, details) =>
  NextResponse.json({ success: false, error: message, ...(details ? { details } : {}) }, { status });

// Compte les produits par catégorie en lisant deux petites colonnes, par pages de 1000
// (une requête de comptage par catégorie en ferait 120 à chaque ouverture de l'Inventaire).
async function loadCounts() {
  const byCategory = new Map();
  let toReview = 0;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabaseAdmin
      .from('products')
      .select('category_id, category_status')
      .order('product_id', { ascending: true })
      .range(from, from + 999);
    if (error) throw error;
    (data || []).forEach((row) => {
      if (row.category_id != null) byCategory.set(row.category_id, (byCategory.get(row.category_id) || 0) + 1);
      if (row.category_status === 'a_valider') toReview += 1;
    });
    if (!data || data.length < 1000) break;
  }
  return { byCategory, toReview };
}

export async function GET() {
  try {
    const { data, error } = await supabaseAdmin
      .from('product_categories')
      .select('id, parent_id, name, slug, sort_order, active')
      .order('sort_order', { ascending: true });
    if (error) throw error;

    const rows = data || [];
    const { byCategory, toReview } = await loadCounts();
    const withCounts = rows.map((c) => ({ ...c, product_count: byCategory.get(c.id) || 0 }));

    return NextResponse.json(
      { success: true, data: withCounts, to_review: toReview },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('Erreur catégories de produits:', error);
    return fail('Erreur lors du chargement des catégories.', 500, error.message);
  }
}
