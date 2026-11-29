/**
 * @file app/api/panel-layouts/[id]/materials/route.js
 * @description API du « Panneau virtuel » — matériel de la soumission liée à une disposition
 *              (écran « Matériel de la soumission » de l'éditeur: classer les lignes et saisir
 *              leurs dimensions sans passer par l'Inventaire).
 *              - GET  → { rows, report }: une rangée par CODE de la soumission (quantités
 *                       additionnées) avec sa fiche panel_specs telle qu'elle est maintenant
 *                       (même décochée) et la présence du produit dans l'inventaire
 *              - POST { specs: [{ product_code, ...champs }], user_id } → crée / met à jour
 *                       plusieurs fiches en une requête (mêmes règles que PUT /api/panel-specs:
 *                       seuls les champs envoyés changent, le produit doit exister), puis
 *                       recalcule le rapport d'import de la disposition.
 *                       Une fiche refusée n'empêche pas les autres: voir `errors`.
 *              Ne touche jamais aux pièces ni à la version de la disposition.
 * @version 1.0.0
 * @date 2026-11-29
 * @changelog
 *   1.0.0 - Version initiale
 */

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../../../lib/supabaseAdmin';
import { linesFromSubmission, refreshImportReport } from '../../../../../lib/services/panel-layouts';
import { cleanCode } from '../../../../../lib/services/panel-specs';
import { sanitizeSpecPayload } from '../../../../../lib/panel/specs';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const fail = (message, status = 400, details) =>
  NextResponse.json({ success: false, error: message, ...(details ? { details } : {}) }, { status });
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_SPECS = 500;

async function inChunks(table, column, values, select) {
  const rows = [];
  for (let i = 0; i < values.length; i += 200) {
    const { data, error } = await supabaseAdmin.from(table).select(select).in(column, values.slice(i, i + 200));
    if (error) throw error;
    rows.push(...(data || []));
  }
  return rows;
}

async function loadContext(id) {
  const { data: layout, error } = await supabaseAdmin
    .from('panel_layouts')
    .select('id, submission_id, submission_number, plate_width_mm, import_report')
    .eq('id', id).maybeSingle();
  if (error) throw error;
  if (!layout) return { layout: null };
  if (!layout.submission_id) return { layout, lines: null };
  const { data: sub, error: subErr } = await supabaseAdmin
    .from('submissions').select('id, submission_number, items').eq('id', layout.submission_id).maybeSingle();
  if (subErr) throw subErr;
  if (!sub) return { layout, lines: null, missingSubmission: true };
  return { layout, lines: linesFromSubmission(sub) };
}

/** Une rangée par code (quantités additionnées); les lignes sans code restent à part, à la fin. */
async function buildRows(lines) {
  const byCode = new Map();
  const noCode = [];
  lines.forEach((l) => {
    const qty = Math.max(1, Math.round(parseFloat(l.quantity) || 1));
    if (!l.code) { noCode.push({ code: '', description: l.description || '', quantity: qty, lines: 1 }); return; }
    const row = byCode.get(l.code);
    if (row) { row.quantity += qty; row.lines += 1; if (!row.description) row.description = l.description || ''; }
    else byCode.set(l.code, { code: l.code, description: l.description || '', quantity: qty, lines: 1 });
  });
  const codes = Array.from(byCode.keys());
  const specs = await inChunks('panel_specs', 'product_code', codes, '*');
  const products = await inChunks('products', 'product_id', codes, 'product_id, description');
  const specByCode = {};
  specs.forEach((s) => { specByCode[s.product_code] = s; });
  const productByCode = {};
  products.forEach((p) => { productByCode[p.product_id] = p; });
  const rows = codes.map((code) => {
    const row = byCode.get(code);
    return {
      ...row,
      description: row.description || productByCode[code]?.description || '',
      product_found: !!productByCode[code],
      spec: specByCode[code] || null,
    };
  });
  return [...rows, ...noCode.map((r) => ({ ...r, product_found: false, spec: null }))];
}

export async function GET(request, { params }) {
  try {
    if (!UUID_RE.test(params.id)) return fail('Disposition introuvable', 404);
    const ctx = await loadContext(params.id);
    if (!ctx.layout) return fail('Disposition introuvable', 404);
    if (ctx.missingSubmission) return fail('La soumission liée à cette disposition est introuvable', 404);
    if (!ctx.lines) return fail('Cette disposition n\'est liée à aucune soumission');
    return NextResponse.json({
      success: true,
      rows: await buildRows(ctx.lines),
      report: ctx.layout.import_report || null,
      submission_number: ctx.layout.submission_number || null,
    });
  } catch (error) {
    console.error('Erreur GET panel-layouts/[id]/materials:', error);
    return fail('Erreur lors de la lecture du matériel de la soumission', 500, error?.message);
  }
}

export async function POST(request, { params }) {
  try {
    if (!UUID_RE.test(params.id)) return fail('Disposition introuvable', 404);
    const body = await request.json();
    const list = Array.isArray(body?.specs) ? body.specs : [];
    if (list.length > MAX_SPECS) return fail(`Trop de fiches à la fois (maximum ${MAX_SPECS})`);
    const userId = body?.user_id && UUID_RE.test(String(body.user_id)) ? body.user_id : null;

    const ctx = await loadContext(params.id);
    if (!ctx.layout) return fail('Disposition introuvable', 404);
    if (ctx.missingSubmission) return fail('La soumission liée à cette disposition est introuvable', 404);
    if (!ctx.lines) return fail('Cette disposition n\'est liée à aucune soumission');

    // Seuls les codes de la soumission peuvent être modifiés d'ici
    const allowed = new Set(ctx.lines.map((l) => l.code).filter(Boolean));
    const errors = [];
    const wanted = [];
    const seen = new Set();
    list.forEach((raw) => {
      const code = cleanCode(raw?.product_code);
      if (!code || seen.has(code)) return;
      seen.add(code);
      if (!allowed.has(code)) { errors.push({ code, error: 'Ce produit n\'est pas dans la soumission' }); return; }
      try {
        const fields = sanitizeSpecPayload(raw || {});
        if (Object.keys(fields).length === 0) return;
        if (userId) fields.updated_by = userId;
        wanted.push({ code, fields });
      } catch (e) {
        errors.push({ code, error: e.message });
      }
    });

    const codes = wanted.map((w) => w.code);
    const products = new Set((await inChunks('products', 'product_id', codes, 'product_id')).map((p) => p.product_id));
    const existing = {};
    (await inChunks('panel_specs', 'product_code', codes, 'id, product_code')).forEach((s) => { existing[s.product_code] = s.id; });

    const saved = [];
    for (const { code, fields } of wanted) {
      if (!products.has(code)) { errors.push({ code, error: 'Produit introuvable dans l\'inventaire' }); continue; }
      const query = existing[code]
        ? supabaseAdmin.from('panel_specs').update(fields).eq('id', existing[code])
        : supabaseAdmin.from('panel_specs').insert({ ...fields, product_code: code });
      const { data, error } = await query.select('id');
      if (error || !data || data.length === 0) {
        errors.push({ code, error: error?.message || 'Aucune fiche modifiée' });
        continue;
      }
      saved.push(code);
    }

    // Rapport d'import recalculé selon les fiches à jour (best-effort: les fiches sont déjà enregistrées)
    let report = ctx.layout.import_report || null;
    let warning = null;
    try {
      report = await refreshImportReport(ctx.layout, ctx.lines);
    } catch (e) {
      console.error('Rapport d\'import non recalculé:', e?.message || e);
      warning = 'Les fiches sont enregistrées, mais le résumé de l\'import n\'a pas pu être recalculé.';
    }

    return NextResponse.json({
      success: true,
      saved,
      errors,
      rows: await buildRows(ctx.lines),
      report,
      ...(warning ? { warning } : {}),
    });
  } catch (error) {
    console.error('Erreur POST panel-layouts/[id]/materials:', error);
    return fail('Erreur lors de l\'enregistrement du matériel', 500, error?.message);
  }
}
