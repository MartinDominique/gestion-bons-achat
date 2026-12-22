/**
 * @file app/api/panel-layouts/[id]/send-enclosure/route.js
 * @description Panneau virtuel — « Envoyer les boîtiers à la soumission ».
 *              Ajoute chaque boîtier retenu (premier boîtier + boîtiers supplémentaires) comme
 *              ligne de la soumission liée à la disposition, s'il n'y est pas déjà. Deux boîtiers
 *              du même code = une ligne de quantité 2 (ou la quantité qui manque).
 *              - GET  → aperçu, rien n'est modifié: soumission, boîtiers (description, vendant,
 *                       coûtant, quantité voulue, déjà présente, à ajouter), total actuel et
 *                       total après ajout
 *              - POST → ajoute les lignes manquantes au format des articles d'une soumission
 *                       (fiche produit complète + quantity + comment) et recalcule
 *                       `amount` (vendant) et `cost_total` (coûtant). Refuse (409) si tout
 *                       est déjà dans la soumission
 *              La confirmation est demandée à l'écran avant le POST.
 * @version 1.1.0
 * @date 2026-12-22
 * @changelog
 *   1.1.0 - Plusieurs boîtiers: tous les boîtiers retenus de la disposition, quantités par code
 *   1.0.1 - Fusion des items non-inventaire dans `products` (un seul type de produit): ne lit plus que la table `products`
 *   1.0.0 - Version initiale (Panneau virtuel PR 4)
 */

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../../../lib/supabaseAdmin';
import { boxesOf } from '../../../../../lib/panel/boxes';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const fail = (message, status = 400, details) =>
  NextResponse.json({ success: false, error: message, ...(details ? { details } : {}) }, { status });
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const round2 = (n) => Math.round(n * 100) / 100;

async function load(id) {
  const { data: layout, error } = await supabaseAdmin
    .from('panel_layouts').select('id, name, enclosure_code, boxes, submission_id, submission_number').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!layout) return { problem: fail('Disposition introuvable', 404) };
  // Quantité voulue par code: tous les boîtiers retenus de la disposition
  const wanted = new Map();
  boxesOf(layout).forEach((b) => { if (b.enclosure_code) wanted.set(b.enclosure_code, (wanted.get(b.enclosure_code) || 0) + 1); });
  if (wanted.size === 0) return { problem: fail('Aucun boîtier retenu dans cette disposition') };
  if (!layout.submission_id) return { problem: fail('Cette disposition n\'est liée à aucune soumission') };

  const { data: submission, error: subErr } = await supabaseAdmin
    .from('submissions').select('id, submission_number, client_name, description, status, items, amount, cost_total')
    .eq('id', layout.submission_id).maybeSingle();
  if (subErr) throw subErr;
  if (!submission) return { problem: fail('La soumission liée n\'existe plus', 404) };

  // Fiches produit des boîtiers
  const codes = [...wanted.keys()];
  const { data: products, error: pErr } = await supabaseAdmin
    .from('products').select('*').in('product_id', codes);
  if (pErr) throw pErr;
  const byCode = new Map((products || []).map((p) => [p.product_id, p]));
  const missingProduct = codes.find((c) => !byCode.has(c));
  if (missingProduct) return { problem: fail(`Le boîtier ${missingProduct} n'existe plus dans l'inventaire`, 404) };

  const items = Array.isArray(submission.items) ? submission.items : [];
  const presentQty = (code) => items
    .filter((it) => it && String(it.product_id || '').trim() === code)
    .reduce((s, it) => s + (num(it.quantity) || 1), 0);
  const enclosures = codes.map((code) => {
    const product = byCode.get(code);
    const want = wanted.get(code);
    const present = presentQty(code);
    const toAdd = Math.max(0, want - present);
    return {
      code, description: product.description || '',
      selling_price: num(product.selling_price), cost_price: num(product.cost_price), stock_qty: num(product.stock_qty),
      wanted: want, present, to_add: toAdd, already_present: toAdd === 0,
      line: toAdd > 0 ? { ...product, is_non_inventory: !!product.is_non_inventory, quantity: toAdd, comment: '' } : null,
    };
  });
  const toAdd = enclosures.filter((e) => e.line);
  const alreadyPresent = toAdd.length === 0;
  const nextItems = [...items, ...toAdd.map((e) => e.line)];
  const totals = (list) => ({
    amount: round2(list.reduce((s, it) => s + num(it?.selling_price) * num(it?.quantity), 0)),
    cost_total: round2(list.reduce((s, it) => s + num(it?.cost_price) * num(it?.quantity), 0)),
  });
  return { layout, submission, enclosures, toAdd, items, alreadyPresent, nextItems, totals };
}

export async function GET(request, { params }) {
  try {
    if (!UUID_RE.test(params.id)) return fail('Disposition introuvable', 404);
    const ctx = await load(params.id);
    if (ctx.problem) return ctx.problem;
    return NextResponse.json({
      success: true,
      data: {
        submission: {
          id: ctx.submission.id, number: ctx.submission.submission_number, client_name: ctx.submission.client_name,
          description: ctx.submission.description, status: ctx.submission.status, lines: ctx.items.length,
        },
        enclosures: ctx.enclosures.map(({ line, ...e }) => e),
        already_present: ctx.alreadyPresent,
        amount_before: ctx.totals(ctx.items).amount,
        amount_after: ctx.totals(ctx.nextItems).amount,
      },
    });
  } catch (error) {
    console.error('Erreur GET send-enclosure:', error);
    return fail('Erreur lors de la vérification de la soumission', 500, error?.message);
  }
}

export async function POST(request, { params }) {
  try {
    if (!UUID_RE.test(params.id)) return fail('Disposition introuvable', 404);
    const ctx = await load(params.id);
    if (ctx.problem) return ctx.problem;
    if (ctx.alreadyPresent) {
      const codes = ctx.enclosures.map((e) => e.code).join(', ');
      return fail(`${ctx.enclosures.length > 1 ? 'Les boîtiers' : 'Le boîtier'} ${codes} ${ctx.enclosures.length > 1 ? 'sont déjà' : 'est déjà'} dans la soumission ${ctx.submission.submission_number || ''}.`, 409);
    }
    const totals = ctx.totals(ctx.nextItems);
    const { data, error } = await supabaseAdmin
      .from('submissions')
      .update({ items: ctx.nextItems, amount: totals.amount, cost_total: totals.cost_total, updated_at: new Date().toISOString() })
      .eq('id', ctx.submission.id)
      .select('id, submission_number, amount');
    if (error) throw error;
    if (!data || data.length === 0) return fail('La soumission n\'a pas été modifiée (aucune ligne mise à jour).', 500);
    return NextResponse.json({
      success: true,
      data: {
        submission_number: data[0].submission_number, amount: totals.amount,
        codes: ctx.toAdd.map((e) => e.code), added: ctx.toAdd.map((e) => ({ code: e.code, quantity: e.to_add })),
      },
    });
  } catch (error) {
    console.error('Erreur POST send-enclosure:', error);
    return fail('Erreur lors de l\'ajout du boîtier à la soumission', 500, error?.message);
  }
}
