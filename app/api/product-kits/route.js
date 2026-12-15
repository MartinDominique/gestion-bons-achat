/**
 * @file app/api/product-kits/route.js
 * @description API des produits assemblés (kits) — table product_kit_components.
 *              - GET ?kit=CODE        → fiche du kit: composantes enrichies (description, unité,
 *                                       coûtant, vendant, En main), coûtant total, quantité
 *                                       assemblable + composante limitante
 *              - GET ?component=CODE  → kits qui utilisent CODE comme composante
 *              - POST { kit_code, component_code, quantity, notes, user_id }
 *                                     → ajoute une composante (ou met à jour sa quantité si elle
 *                                       existe déjà). Refuse: kit = composante, composante
 *                                       introuvable, composante qui est elle-même un kit (un seul
 *                                       niveau), kit qui est déjà la composante d'un autre kit.
 *              Passe par supabaseAdmin (même modèle que product-associations).
 * @version 1.0.0
 * @date 2026-12-15
 * @changelog
 *   1.0.0 - Version initiale (produits assemblés)
 */

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseAdmin';
import { kitSummary, kitsUsingComponent, isMissingSchema } from '../../../lib/services/product-kits';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const MIGRATION_HINT = 'Migration « 20261215_create_product_kits.sql » non appliquée dans Supabase.';

const fail = (error, status = 400, extra = {}) =>
  NextResponse.json({ success: false, error, ...extra }, { status });

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const kit = (searchParams.get('kit') || '').trim();
    const component = (searchParams.get('component') || '').trim();

    if (component) {
      const kits = await kitsUsingComponent(supabaseAdmin, component);
      return NextResponse.json({ success: true, component_code: component, kits });
    }
    if (!kit) return fail('Paramètre « kit » ou « component » requis.');

    const summary = await kitSummary(supabaseAdmin, kit);
    return NextResponse.json({
      success: true,
      ...summary,
      warning: summary.migration_missing ? MIGRATION_HINT : undefined,
    });
  } catch (error) {
    console.error('Erreur GET product-kits:', error);
    return fail(error.message || 'Erreur interne', 500);
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const kit_code = String(body.kit_code ?? '').trim();
    const component_code = String(body.component_code ?? '').trim();
    const quantity = parseFloat(body.quantity);
    const notes = typeof body.notes === 'string' && body.notes.trim() ? body.notes.trim() : null;

    if (!kit_code || !component_code) return fail('Code du kit et code de la composante requis.');
    if (kit_code.toUpperCase() === component_code.toUpperCase()) return fail('Un produit ne peut pas être sa propre composante.');
    if (!(quantity > 0)) return fail('La quantité par kit doit être supérieure à 0.');

    // Les deux fiches doivent exister
    const { data: prods, error: pErr } = await supabaseAdmin
      .from('products')
      .select('product_id, description, is_kit')
      .in('product_id', [kit_code, component_code]);
    if (pErr) {
      if (isMissingSchema(pErr)) return fail(MIGRATION_HINT, 409);
      throw pErr;
    }
    const kitRow = (prods || []).find((p) => p.product_id === kit_code);
    const compRow = (prods || []).find((p) => p.product_id === component_code);
    if (!kitRow) return fail(`Produit « ${kit_code} » introuvable dans l'inventaire.`, 404);
    if (!compRow) return fail(`Composante « ${component_code} » introuvable dans l'inventaire.`, 404);

    // Un seul niveau: une composante n'est jamais un kit, un kit n'est jamais une composante
    if (compRow.is_kit) {
      return fail(`« ${component_code} » est lui-même un produit assemblé: un kit ne peut pas contenir un autre kit.`);
    }
    const { data: usedAsComponent, error: uErr } = await supabaseAdmin
      .from('product_kit_components')
      .select('kit_code')
      .eq('component_code', kit_code)
      .limit(1);
    if (uErr) {
      if (isMissingSchema(uErr)) return fail(MIGRATION_HINT, 409);
      throw uErr;
    }
    if (usedAsComponent && usedAsComponent.length > 0) {
      return fail(`« ${kit_code} » est déjà la composante du kit « ${usedAsComponent[0].kit_code} »: un kit ne peut pas en contenir un autre.`);
    }

    // Déjà présente → mise à jour de la quantité (pas de doublon)
    const { data: existing } = await supabaseAdmin
      .from('product_kit_components')
      .select('id')
      .eq('kit_code', kit_code)
      .eq('component_code', component_code)
      .maybeSingle();

    let row;
    if (existing) {
      const { data, error } = await supabaseAdmin
        .from('product_kit_components')
        .update({ quantity, notes, updated_at: new Date().toISOString() })
        .eq('id', existing.id)
        .select()
        .single();
      if (error) throw error;
      row = { ...data, updated: true };
    } else {
      const { count } = await supabaseAdmin
        .from('product_kit_components')
        .select('id', { count: 'exact', head: true })
        .eq('kit_code', kit_code);
      const { data, error } = await supabaseAdmin
        .from('product_kit_components')
        .insert({ kit_code, component_code, quantity, notes, sort_order: count || 0, user_id: body.user_id || null })
        .select()
        .single();
      if (error) throw error;
      row = { ...data, created: true };
    }

    const summary = await kitSummary(supabaseAdmin, kit_code);
    return NextResponse.json({ success: true, data: row, ...summary });
  } catch (error) {
    console.error('Erreur POST product-kits:', error);
    return fail(error.message || 'Erreur interne', 500);
  }
}
