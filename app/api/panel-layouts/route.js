/**
 * @file app/api/panel-layouts/route.js
 * @description API du « Panneau virtuel » — dispositions (table panel_layouts).
 *              - GET  → liste des dispositions (sans les pièces), la plus récente d'abord
 *              - POST { name, project_code, client_name, ... } → nouvelle disposition vide
 *              - POST { duplicate_from: id, name? }            → copie d'une disposition
 *                (brouillon, version 1; le lien soumission/BT n'est pas copié)
 *              - POST { from_submission: id }                  → disposition créée depuis une soumission:
 *                un boîtier par boîtier de la soumission dont la fiche est complète (le premier
 *                dans les colonnes, les autres dans `boxes`, retenus d'emblée); les pièces « sur le
 *                fond » et de porte sont déposées dans la zone « à placer », à droite du DERNIER
 *                boîtier; le reste est classé dans import_report (hors fond, dimensions
 *                manquantes, ignorées)
 *              - GET ?mode=submissions&search=                 → soumissions à proposer (N°, client, description)
 *              Passe par supabaseAdmin (même modèle que panel_specs).
 * @version 1.1.0
 * @date 2026-12-22
 * @changelog
 *   1.1.0 - Plusieurs boîtiers: l'import crée un boîtier par boîtier complet de la soumission (la liste recule sans la colonne `boxes` tant que la migration manque)
 *   1.0.1 - Lecture des lignes de la soumission via linesFromSubmission() (partagé avec l'écran « Matériel »)
 *   1.0.0 - Version initiale (Panneau virtuel PR 2)
 */

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../lib/supabaseAdmin';
import {
  LAYOUT_LIST_COLS, sanitizeLayoutFields, sanitizeItems, buildItemsFromLines, linesFromSubmission,
  loadSpecsForLines, enclosureBoxesFromLines, pendingTargetFor,
} from '../../../lib/services/panel-layouts';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const fail = (message, status = 400, details) =>
  NextResponse.json({ success: false, error: message, ...(details ? { details } : {}) }, { status });
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    if (searchParams.get('mode') === 'submissions') {
      const search = (searchParams.get('search') || '').trim().replace(/[%,()]/g, ' ');
      let query = supabaseAdmin
        .from('submissions')
        .select('id, submission_number, client_name, description, status, created_at')
        .order('created_at', { ascending: false })
        .limit(40);
      if (search) {
        query = query.or(`submission_number.ilike.%${search}%,client_name.ilike.%${search}%,description.ilike.%${search}%`);
      }
      const { data, error } = await query;
      if (error) throw error;
      return NextResponse.json({ success: true, data: data || [] });
    }

    const rows = [];
    // Colonne boxes absente (migration 20261222 pas encore passée): la liste se charge quand même, sans les boîtiers supplémentaires
    let cols = LAYOUT_LIST_COLS;
    for (let page = 0; ; page++) {
      let { data, error } = await supabaseAdmin
        .from('panel_layouts')
        .select(cols)
        .order('updated_at', { ascending: false })
        .order('id', { ascending: true })
        .range(page * 1000, page * 1000 + 999);
      if (error && page === 0 && /boxes/.test(error.message || '')) {
        cols = LAYOUT_LIST_COLS.replace(/,\s*boxes\b/, '');
        ({ data, error } = await supabaseAdmin
          .from('panel_layouts')
          .select(cols)
          .order('updated_at', { ascending: false })
          .order('id', { ascending: true })
          .range(0, 999));
      }
      if (error) throw error;
      rows.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    return NextResponse.json({ success: true, data: rows });
  } catch (error) {
    console.error('Erreur GET panel-layouts:', error);
    return fail('Erreur lors du chargement des dispositions', 500, error?.message);
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const userId = body?.user_id && UUID_RE.test(String(body.user_id)) ? body.user_id : null;
    let row;

    if (body?.from_submission != null) {
      const subId = parseInt(body.from_submission, 10);
      if (!subId) return fail('Soumission invalide');
      const { data: sub, error: subErr } = await supabaseAdmin
        .from('submissions').select('id, submission_number, client_name, description, items').eq('id', subId).maybeSingle();
      if (subErr) throw subErr;
      if (!sub) return fail('Soumission introuvable', 404);
      const lines = linesFromSubmission(sub);
      // Un boîtier par boîtier complet de la soumission; les pièces à placer vont à droite du dernier
      const specs = await loadSpecsForLines(lines);
      const boxes = enclosureBoxesFromLines(lines, specs);
      const [main, ...extra] = boxes;
      const { items, report } = await buildItemsFromLines(lines, pendingTargetFor(boxes, specs), specs);
      row = {
        name: (body.name && String(body.name).trim()) || `${sub.submission_number || 'Soumission'} — ${sub.description || sub.client_name || ''}`.slice(0, 120),
        project_code: body.project_code ? String(body.project_code).trim().slice(0, 120) : null,
        client_name: sub.client_name || null,
        submission_id: sub.id,
        submission_number: sub.submission_number || null,
        enclosure_code: main.enclosure_code,
        plate_width_mm: main.plate_width_mm,
        plate_height_mm: main.plate_height_mm,
        boxes: extra,
        items: sanitizeItems(items),
        import_report: { ...report, source: 'submission', number: sub.submission_number, lines: lines.length, imported_at: new Date().toISOString() },
        user_id: userId,
      };
    } else if (body?.duplicate_from) {
      if (!UUID_RE.test(String(body.duplicate_from))) return fail('Disposition à dupliquer invalide');
      const { data: src, error: srcErr } = await supabaseAdmin
        .from('panel_layouts').select('*').eq('id', body.duplicate_from).maybeSingle();
      if (srcErr) throw srcErr;
      if (!src) return fail('Disposition à dupliquer introuvable', 404);
      const { id, created_at, updated_at, version, status, submission_id, submission_number,
        work_order_id, work_order_number, user_id, ...copy } = src;
      row = { ...copy, name: (body.name && String(body.name).trim()) || `${src.name} (copie)`, user_id: userId };
    } else {
      let fields;
      try {
        fields = sanitizeLayoutFields(body || {});
      } catch (e) {
        return fail(e.message);
      }
      if (!fields.name) return fail('Le nom de la disposition est requis');
      row = { ...fields, user_id: userId };
    }

    let { data, error } = await supabaseAdmin.from('panel_layouts').insert(row).select('*').single();
    // Colonne boxes absente (migration 20261222 pas encore passée): on crée quand même, à un seul boîtier
    let warning;
    if (error && Object.prototype.hasOwnProperty.call(row, 'boxes') && /boxes/.test(error.message || '')) {
      const { boxes, ...rest } = row;
      ({ data, error } = await supabaseAdmin.from('panel_layouts').insert(rest).select('*').single());
      if (!error && Array.isArray(boxes) && boxes.length > 0) {
        warning = 'Les boîtiers supplémentaires n\'ont pas pu être créés: la migration 20261222_add_panel_layouts_boxes.sql n\'est pas encore appliquée.';
      }
    }
    if (error) throw error;
    return NextResponse.json({ success: true, data, ...(warning ? { warning } : {}) });
  } catch (error) {
    console.error('Erreur POST panel-layouts:', error);
    return fail('Erreur lors de la création de la disposition', 500, error?.message);
  }
}
