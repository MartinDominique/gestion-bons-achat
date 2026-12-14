/**
 * @file app/api/products/groups/route.js
 * @description API pour récupérer les groupes de produits distincts
 *              - Combine les groupes de products et non_inventory_items
 *              - Retourne une liste triée alphabétiquement
 * @version 1.1.2
 * @date 2026-12-14
 * @changelog
 *   1.1.2 - `export const revalidate = 0` (avec force-dynamic): sans lui, Next.js 14 mettait en cache pour toujours les lectures Supabase d'une route GET seule
 *   1.1.1 - Fusion des items non-inventaire dans `products` (un seul type de produit): ne lit plus que la table `products`
 *   1.1.0 - `export const dynamic = 'force-dynamic'`: sans cette directive, Next.js 14
 *           met en cache statique une route GET() sans paramètre => la liste des groupes
 *           restait figée à l'état du dernier déploiement (même bug que reservations v1.2.0)
 *   1.0.0 - Version initiale
 */

import { NextResponse } from 'next/server';
import { supabaseAdmin as supabase } from '../../../../lib/supabaseAdmin';

// OBLIGATOIRE: route GET() sans paramètre => sinon cache statique Next.js 14
export const dynamic = 'force-dynamic';
// OBLIGATOIRE aussi: sans revalidate = 0, Next.js 14 met en cache (pour toujours) les lectures
// Supabase d'une route GET seule, même avec force-dynamic (voir lib/supabaseFetch.js).
export const revalidate = 0;

export async function GET() {
  try {
    // Récupérer les groupes distincts des products
    const { data: productGroups, error: pgError } = await supabase
      .from('products')
      .select('product_group')
      .not('product_group', 'is', null)
      .not('product_group', 'eq', '');

    if (pgError) {
      console.error('Erreur groups products:', pgError);
      return NextResponse.json(
        { success: false, error: pgError.message },
        { status: 500 }
      );
    }

    // Dédupliquer
    const allGroups = new Set();
    (productGroups || []).forEach(row => {
      if (row.product_group && row.product_group.trim()) {
        allGroups.add(row.product_group.trim());
      }
    });

    const sortedGroups = [...allGroups].sort((a, b) => a.localeCompare(b, 'fr-CA'));

    return NextResponse.json({
      success: true,
      data: sortedGroups,
      total: sortedGroups.length,
    });

  } catch (error) {
    console.error('Erreur API products/groups:', error);
    return NextResponse.json(
      { success: false, error: 'Erreur serveur lors du chargement des groupes' },
      { status: 500 }
    );
  }
}
