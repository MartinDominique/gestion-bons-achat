/**
 * @file app/api/products/route.js
 * @description API GET produits (inventaire + non-inventaire) pour la recherche de matériaux (BT/BL)
 *              - Mode inventory_only: produits de la table products (paginé)
 *              - Mode non_inventory_only: produits de la table non_inventory_items
 * @version 1.4.0
 * @date 2026-12-15
 * @changelog
 *   1.4.0 - Renvoie `is_kit` (produit assemblé) pour la pastille « Kit » des BT/BL; repli sans la colonne si la migration n'est pas appliquée
 *   1.3.1 - `force-dynamic` + `revalidate = 0` (route GET seule: lectures Supabase jamais mises en cache par Next.js 14)
 *   1.3.0 - Un seul type de produit: retourne tous les produits de `products` (+ is_non_inventory); le mode non_inventory_only ne retourne plus rien
 *   1.2.0 - Recherche tolérante: « p1540 » trouve « P1-540 » (tirets/accents ignorés)
 *   1.1.0 - Fix: lire le vrai stock_qty (et prix) des items non-inventaire au lieu de forcer 0.
 *           Un item non-inventaire réceptionné affichait "Stock: 0" dans la recherche BT/BL
 *           alors que la page Inventaire (select *) montrait la vraie quantité.
 *   1.0.0 - Version initiale
 */
import { NextResponse } from 'next/server';
import { supabaseAdmin as supabase } from '../../../lib/supabaseAdmin';
import { searchWithFallback } from '../../../lib/utils/productSearch';

// OBLIGATOIRE: route GET qui lit la base → jamais statique, lectures Supabase jamais mises en cache
// par Next.js 14 (voir CLAUDE.md « Routes API GET » et lib/supabaseFetch.js).
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const page = parseInt(searchParams.get('page') || '0');
    const limit = parseInt(searchParams.get('limit') || '1000');
    const search = searchParams.get('search') || '';
    const inventoryOnly = searchParams.get('inventory_only') === 'true';
    const nonInventoryOnly = searchParams.get('non_inventory_only') === 'true';

    // ========================================
    // MODE 1 (ancien): NON-INVENTAIRE — vide depuis la fusion
    // ========================================
    if (nonInventoryOnly) {
      // Depuis la fusion (2026-11-28), tous les produits sont dans `products`:
      // ce mode ne retourne plus rien (gardé pour un ancien écran encore ouvert).
      return NextResponse.json([]);
    }

    // ========================================
    // MODE 2: TOUS LES PRODUITS (avec pagination)
    // ========================================
    // Recherche tolérante: « p1540 » trouve « P1-540 » (tirets/accents ignorés)
    const buildProductsQuery = (orFilter, withKit = true) => {
      let q = supabase
        .from('products')
        .select(`
          product_id,
          description,
          unit,
          selling_price,
          cost_price,
          stock_qty,
          product_group,
          is_non_inventory${withKit ? ',\n          is_kit' : ''}
        `);

      if (orFilter) q = q.or(orFilter);

      q = q.order('description', { ascending: true });

      // Pagination
      if (page > 0 || limit < 1000) {
        const from = page * limit;
        const to = from + limit - 1;
        q = q.range(from, to);
      }

      return q;
    };

    const runQuery = (withKit) => (search
      ? searchWithFallback((orFilter) => buildProductsQuery(orFilter, withKit), search, ['description', 'product_id', 'product_group'])
      : buildProductsQuery(null, withKit));

    let { data, error } = await runQuery(true);
    // Migration « produits assemblés » non appliquée (colonne is_kit absente) → même réponse qu'avant
    if (error && /is_kit/i.test(error.message || '')) {
      ({ data, error } = await runQuery(false));
    }

    if (error) {
      console.error('Erreur products:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const formatted = data?.map(product => ({
      id: product.product_id,
      product_id: product.product_id,
      name: product.description,
      description: product.description,
      category: product.product_group || 'Divers',
      product_group: product.product_group,
      unit: product.unit || 'unité',
      price: product.selling_price || 0,
      cost_price: product.cost_price || 0,
      selling_price: product.selling_price || 0,
      stock_qty: product.stock_qty || 0,
      is_non_inventory: !!product.is_non_inventory,
      is_inventory: !product.is_non_inventory,
      is_kit: !!product.is_kit
    })) || [];

    return NextResponse.json(formatted);

  } catch (error) {
    console.error('Erreur API products:', error);
    return NextResponse.json({ 
      error: 'Erreur serveur lors du chargement des produits' 
    }, { status: 500 });
  }
}
