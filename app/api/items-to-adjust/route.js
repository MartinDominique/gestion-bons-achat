/**
 * @file app/api/items-to-adjust/route.js
 * @description API de la liste « À Ajuster » (quantités d'inventaire à corriger).
 *              - GET: liste des articles marqués, enrichie de la fiche vivante
 *                (En main actuel, description, unité, coûtant, « Tenu en stock »).
 *                `?count=1` → seulement le nombre (pastille de la navigation).
 *              - POST: marque un article depuis un BT/BL/Soumission/AF/Inventaire.
 *                Rien ne change dans le stock. Un même code produit n'est listé
 *                qu'une fois: un 2e tap met à jour la provenance (merged: true).
 *              L'application des quantités comptées est dans ./apply/route.js.
 * @version 1.0.0
 * @date 2026-12-11
 * @changelog
 *   1.0.0 - Version initiale (liste « À Ajuster »)
 */

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseAdmin';
import { SOURCE_TYPES } from '../../../lib/utils/adjustList';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const TABLE_MISSING = /relation .*items_to_adjust.* does not exist/i;

function missingTableResponse() {
  return NextResponse.json(
    {
      success: false,
      error:
        'La table items_to_adjust n\'existe pas encore: exécuter la migration 20261211b_create_items_to_adjust.sql dans Supabase.',
    },
    { status: 500 }
  );
}

/**
 * GET /api/items-to-adjust            → { success, data: [...] }
 * GET /api/items-to-adjust?count=1    → { success, count }
 */
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);

    if (searchParams.get('count')) {
      const { count, error } = await supabaseAdmin
        .from('items_to_adjust')
        .select('id', { count: 'exact', head: true });
      if (error) {
        if (TABLE_MISSING.test(error.message || '')) return NextResponse.json({ success: true, count: 0, warning: 'table manquante' });
        throw new Error(error.message);
      }
      return NextResponse.json({ success: true, count: count || 0 });
    }

    const { data, error } = await supabaseAdmin
      .from('items_to_adjust')
      .select('*')
      .order('created_at', { ascending: true });

    if (error) {
      if (TABLE_MISSING.test(error.message || '')) return missingTableResponse();
      console.error('Erreur lecture items_to_adjust:', error);
      return NextResponse.json(
        { success: false, error: `Erreur lors de la lecture de la liste à ajuster: ${error.message}` },
        { status: 500 }
      );
    }

    const items = data || [];
    const codes = [...new Set(items.map((it) => String(it.product_code || '').trim()).filter(Boolean))];

    const invMap = new Map();
    if (codes.length > 0) {
      const { data: products, error: prodErr } = await supabaseAdmin
        .from('products')
        .select('product_id, description, unit, stock_qty, cost_price, selling_price, is_non_inventory, supplier, product_group')
        .in('product_id', codes);
      if (prodErr) throw new Error(`products: ${prodErr.message}`);
      (products || []).forEach((p) => invMap.set(String(p.product_id).trim(), p));
    }

    items.forEach((it) => {
      const p = invMap.get(String(it.product_code || '').trim());
      it.product_found = !!p;
      it.inv_stock_qty = p ? parseFloat(p.stock_qty) || 0 : null;
      it.inv_description = p?.description ?? it.description ?? '';
      it.inv_unit = p?.unit ?? it.unit ?? 'UN';
      it.inv_cost_price = p?.cost_price ?? null;
      it.inv_is_non_inventory = p ? !!p.is_non_inventory : null;
      it.inv_supplier = p?.supplier ?? null;
    });

    return NextResponse.json({ success: true, data: items });
  } catch (err) {
    console.error('Erreur GET /api/items-to-adjust:', err);
    return NextResponse.json({ success: false, error: `Erreur serveur: ${err.message}` }, { status: 500 });
  }
}

/**
 * POST /api/items-to-adjust
 * Body: { product_code (ou product_id), description, unit,
 *         source_type, source_id, source_number, client_name, notes, user_id }
 */
export async function POST(request) {
  try {
    const body = await request.json();
    const {
      product_id = null,
      product_code = null,
      description = null,
      unit = null,
      source_type = 'manual',
      source_id = null,
      source_number = null,
      client_name = null,
      notes = null,
      user_id = null,
    } = body || {};

    const code = String(product_code || (product_id != null ? product_id : '') || '').trim();
    if (!code) {
      return NextResponse.json({ success: false, error: 'Le code produit est requis' }, { status: 400 });
    }

    // Fiche produit: complète description / unité manquantes (l'ajout reste permis sans fiche)
    const { data: product, error: prodErr } = await supabaseAdmin
      .from('products')
      .select('product_id, description, unit, stock_qty')
      .eq('product_id', code)
      .maybeSingle();
    if (prodErr) throw new Error(`products: ${prodErr.message}`);

    const cleanSourceType = SOURCE_TYPES.includes(source_type) ? source_type : 'manual';
    const now = new Date().toISOString();
    const sourceFields = {
      source_type: cleanSourceType,
      source_id: source_id != null && source_id !== '' ? String(source_id) : null,
      source_number: source_number ? String(source_number).trim() : null,
      client_name: client_name ? String(client_name).trim() : null,
      updated_at: now,
    };

    // Déjà dans la liste → on garde UNE ligne, provenance la plus récente
    const { data: existing, error: existErr } = await supabaseAdmin
      .from('items_to_adjust')
      .select('id, notes')
      .eq('product_code', code)
      .maybeSingle();
    if (existErr) {
      if (TABLE_MISSING.test(existErr.message || '')) return missingTableResponse();
      throw new Error(existErr.message);
    }

    if (existing) {
      const updates = { ...sourceFields };
      if (notes && String(notes).trim()) updates.notes = String(notes).trim();
      const { data: merged, error: mergeErr } = await supabaseAdmin
        .from('items_to_adjust')
        .update(updates)
        .eq('id', existing.id)
        .select()
        .single();
      if (mergeErr) throw new Error(mergeErr.message);
      return NextResponse.json({ success: true, data: merged, merged: true, current_stock: product ? parseFloat(product.stock_qty) || 0 : null });
    }

    const { data, error } = await supabaseAdmin
      .from('items_to_adjust')
      .insert({
        product_code: code,
        description: (description && String(description).trim()) || product?.description || null,
        unit: (unit && String(unit).trim()) || product?.unit || null,
        notes: notes && String(notes).trim() ? String(notes).trim() : null,
        user_id: user_id || null,
        ...sourceFields,
      })
      .select()
      .single();

    if (error) {
      // Course entre deux taps: la contrainte UNIQUE a gagné → on considère l'article marqué
      if (error.code === '23505') {
        return NextResponse.json({ success: true, merged: true, data: null });
      }
      console.error('Erreur création item à ajuster:', error);
      return NextResponse.json(
        { success: false, error: `Erreur lors de l'ajout à la liste à ajuster: ${error.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, data, merged: false, current_stock: product ? parseFloat(product.stock_qty) || 0 : null });
  } catch (err) {
    console.error('Erreur POST /api/items-to-adjust:', err);
    return NextResponse.json({ success: false, error: `Erreur serveur: ${err.message}` }, { status: 500 });
  }
}
