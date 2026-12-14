/**
 * @file app/api/products/search/route.js
 * @description API de recherche serveur pour l'inventaire
 *              - Recherche dans products ET non_inventory_items
 *              - Recherche par product_id et description avec .ilike()
 *              - Max 50 résultats combinés (25 par table)
 *              - Support filtre par product_group
 *              - Mode "load all" pour charger tous les produits
 *              - Mode "load by group" pour charger un groupe spécifique
 * @version 1.3.1
 * @date 2026-12-14
 * @changelog
 *   1.3.1 - `force-dynamic` + `revalidate = 0` (route GET seule: lectures Supabase jamais mises en cache par Next.js 14)
 *   1.3.0 - Filtres du catalogue (category, manufacturer, stocked, status=a_valider) + mode=filter (liste paginée sans mot-clé)
 *   1.2.0 - Un seul type de produit: recherche dans `products` seulement (max 50, paramètre limit)
 *   1.1.0 - Recherche tolérante: « p1540 » trouve « P1-540 » (tirets/accents ignorés)
 *   1.0.0 - Version initiale — recherche serveur inventaire
 */

import { NextResponse } from 'next/server';
import { supabaseAdmin as supabase } from '../../../../lib/supabaseAdmin';
import { searchWithFallback } from '../../../../lib/utils/productSearch';

// OBLIGATOIRE: route GET qui lit la base → jamais statique, lectures Supabase jamais mises en cache
// par Next.js 14 (voir CLAUDE.md « Routes API GET » et lib/supabaseFetch.js).
export const dynamic = 'force-dynamic';
export const revalidate = 0;

// Filtres du catalogue, communs à tous les modes:
//   category=ID (une catégorie de niveau 1 inclut ses sous-catégories) · manufacturer=ID | none
//   stocked=yes|no (« Tenu en stock ») · status=a_valider (produits à classer)
async function buildCatalogFilter(searchParams) {
  const category = searchParams.get('category') || '';
  const manufacturer = searchParams.get('manufacturer') || '';
  const stocked = searchParams.get('stocked') || '';
  const status = searchParams.get('status') || '';

  let categoryIds = null;
  if (category) {
    const id = parseInt(category, 10);
    const { data, error } = await supabase.from('product_categories').select('id').eq('parent_id', id);
    if (error) throw error;
    categoryIds = [id, ...(data || []).map((c) => c.id)];
  }

  const active = !!(categoryIds || manufacturer || stocked || status);
  const apply = (query) => {
    let q = query;
    if (categoryIds) q = q.in('category_id', categoryIds);
    if (manufacturer === 'none') q = q.is('manufacturer_id', null);
    else if (manufacturer) q = q.eq('manufacturer_id', parseInt(manufacturer, 10));
    if (stocked === 'yes') q = q.eq('is_non_inventory', false);
    if (stocked === 'no') q = q.eq('is_non_inventory', true);
    if (status === 'a_valider') q = q.eq('category_status', 'a_valider');
    return q;
  };
  return { active, apply };
}

const FILTER_MAX = 3000;

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const catalog = await buildCatalogFilter(searchParams);
    const search = searchParams.get('search') || '';
    const group = searchParams.get('group') || '';
    const mode = searchParams.get('mode') || 'search'; // 'search', 'all', 'group'
    const limit = Math.min(parseInt(searchParams.get('limit') || '50'), 200);

    // ========================================
    // MODE RECHERCHE (défaut) — 2+ caractères requis
    // ========================================
    if (mode === 'search') {
      if (search.length < 2) {
        return NextResponse.json({ success: true, data: [], total: 0 });
      }

      // Recherche tolérante: « p1540 » trouve « P1-540 » (tirets/accents ignorés)
      const searchColumns = ['product_id', 'description'];

      // Recherche dans products (max 50)
      const { data: productsData, error: productsError } = await searchWithFallback(
        (orFilter) =>
          catalog.apply(supabase.from('products').select('*'))
            .or(orFilter)
            .order('product_id', { ascending: true })
            .limit(limit),
        search,
        searchColumns
      );

      if (productsError) {
        console.error('Erreur recherche products:', productsError);
        return NextResponse.json(
          { success: false, error: productsError.message },
          { status: 500 }
        );
      }

      const results = (productsData || []).map(p => ({ ...p, _source: 'products' }));

      return NextResponse.json({
        success: true,
        data: results,
        total: results.length,
      });
    }

    // ========================================
    // MODE FILTRE — tous les produits qui passent les filtres du catalogue (paginé)
    // ========================================
    if (mode === 'filter') {
      if (!catalog.active) {
        return NextResponse.json({ success: true, data: [], total: 0 });
      }
      const rows = [];
      for (let from = 0; from < FILTER_MAX; from += 1000) {
        const { data: batch, error } = await catalog.apply(supabase.from('products').select('*'))
          .order('product_id', { ascending: true })
          .range(from, from + 999);
        if (error) {
          return NextResponse.json({ success: false, error: error.message }, { status: 500 });
        }
        rows.push(...(batch || []));
        if (!batch || batch.length < 1000) break;
      }
      return NextResponse.json({
        success: true,
        data: rows.map((p) => ({ ...p, _source: 'products' })),
        total: rows.length,
        truncated: rows.length >= FILTER_MAX,
      });
    }

    // ========================================
    // MODE CHARGER TOUT
    // ========================================
    if (mode === 'all') {
      // Charger products par pagination
      const allProducts = [];
      let page = 0;
      const pageSize = 1000;

      while (true) {
        const { data: batch, error } = await supabase
          .from('products')
          .select('*')
          .range(page * pageSize, (page + 1) * pageSize - 1)
          .order('product_id', { ascending: true });

        if (error) {
          return NextResponse.json(
            { success: false, error: error.message },
            { status: 500 }
          );
        }
        if (!batch || batch.length === 0) break;
        allProducts.push(...batch);
        if (batch.length < pageSize) break;
        page++;
      }

      const results = allProducts.map(p => ({ ...p, _source: 'products' }));

      return NextResponse.json({
        success: true,
        data: results,
        total: results.length,
      });
    }

    // ========================================
    // MODE CHARGER PAR GROUPE
    // ========================================
    if (mode === 'group' && group) {
      // Charger products du groupe
      const { data: productsData, error: productsError } = await supabase
        .from('products')
        .select('*')
        .eq('product_group', group)
        .order('product_id', { ascending: true });

      if (productsError) {
        return NextResponse.json(
          { success: false, error: productsError.message },
          { status: 500 }
        );
      }

      const results = (productsData || []).map(p => ({ ...p, _source: 'products' }));

      return NextResponse.json({
        success: true,
        data: results,
        total: results.length,
      });
    }

    return NextResponse.json({
      success: false,
      error: 'Paramètres invalides. Utilisez mode=search|filter|all|group',
    }, { status: 400 });

  } catch (error) {
    console.error('Erreur API products/search:', error);
    return NextResponse.json(
      { success: false, error: 'Erreur serveur lors de la recherche' },
      { status: 500 }
    );
  }
}
