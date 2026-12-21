/**
 * @file lib/services/panel-layouts.js
 * @description Panneau virtuel — helpers SERVEUR des dispositions (table panel_layouts).
 *              - sanitizeLayoutFields(): ne garde que les champs connus, nombres validés
 *              - sanitizeItems(): pièces / rails / goulottes nettoyés (types, nombres bornés,
 *                textes tronqués) avant l'écriture du JSONB
 *              - buildItemsFromLines(): classe les lignes d'une soumission / d'un BT et crée les
 *                pièces « à placer » (import)
 *              - renameLayoutCode(): cascade d'un renommage de code produit
 *                (items[].product_id + enclosure_code + boxes[].enclosure_code)
 *              - Plusieurs boîtiers: sanitizeBoxes() (panel_layouts.boxes), items[].box,
 *                enclosureBoxesFromLines() (un boîtier par boîtier de la soumission)
 * @version 1.6.0
 * @date 2026-12-22
 * @changelog
 *   1.6.0 - Plusieurs boîtiers par disposition: champ `boxes`, pièce `box`, import qui crée un boîtier par
 *           boîtier complet de la soumission et dépose les pièces à droite du DERNIER boîtier
 *   1.5.0 - Champ door_count (1 ou 2 portes)
 *   1.4.0 - linesFromSubmission() + refreshImportReport(): le rapport d'import se recalcule quand les
 *           fiches changent (écran « Matériel de la soumission » de l'éditeur)
 *   1.3.0 - snapshotLayout(): copie d'une disposition dans panel_layout_versions (20 dernières gardées)
 *   1.2.0 - Forme ronde (`shape: 'round'`) acceptée
 *   1.1.0 - Pièces de porte (zone 'door', profondeur arrière `rear`) acceptées et créées à l'import;
 *           champ hinge_side (Panneau virtuel PR 3)
 *   1.0.0 - Version initiale (Panneau virtuel PR 2)
 */

import { supabaseAdmin } from '../supabaseAdmin';
import { itemFromSpec, doorItemFromSpec, isSpecPlaceable } from '../panel/items';
import { DOOR_ESTIMATE_MARGIN, enclosureAsInstalled, isEnclosureComplete } from '../panel/layout';
import { MAIN_BOX, MAX_BOXES, newBox, boxFrames } from '../panel/boxes';

export const LAYOUT_LIST_COLS =
  'id, name, project_code, client_name, submission_number, work_order_number, enclosure_code, orientation, ' +
  'plate_width_mm, plate_height_mm, boxes, status, version, created_at, updated_at';

const ORIENTATIONS = ['portrait', 'landscape', 'side_left', 'side_right'];
const KINDS = ['component', 'free', 'rail', 'duct'];
const MAX_MM = 100000;
const MAX_ITEMS = 1000;

const num = (v, { min = -MAX_MM, max = MAX_MM, fallback = 0 } = {}) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.'));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
};
const numOrNull = (v, opts) => (v === null || v === undefined || v === '' ? null : num(v, opts));
const text = (v, max = 300) => {
  const s = v == null ? '' : String(v).trim();
  return s === '' ? null : s.slice(0, max);
};

export function sanitizeItems(input) {
  if (!Array.isArray(input)) throw new Error('Liste de pièces invalide');
  if (input.length > MAX_ITEMS) throw new Error(`Trop de pièces (maximum ${MAX_ITEMS})`);
  const seen = new Set();
  return input.map((raw, index) => {
    const kind = KINDS.includes(raw?.kind) ? raw.kind : null;
    if (!kind) throw new Error(`Pièce ${index + 1}: type invalide`);
    let id = text(raw.id, 64) || `i${index}`;
    while (seen.has(id)) id = `${id}_${index}`;
    seen.add(id);
    const item = {
      id,
      kind,
      product_id: kind === 'component' ? text(raw.product_id, 120) : null,
      label: text(raw.label, 120) || 'Pièce',
      description: text(raw.description, 300),
      x: num(raw.x),
      y: num(raw.y),
      w: num(raw.w, { min: 0.1, fallback: 50 }),
      h: num(raw.h, { min: 0.1, fallback: 50 }),
      d: numOrNull(raw.d, { min: 0 }),
      rot: raw.rot === 90 ? 90 : 0,
    };
    if (kind === 'component' || kind === 'free') {
      const c = Array.isArray(raw.c) ? raw.c : [0, 0, 0, 0];
      item.c = [0, 1, 2, 3].map((k) => num(c[k], { min: 0 }));
      item.repeated = raw.repeated === true;
      item.unit_w = item.repeated ? numOrNull(raw.unit_w, { min: 0.1 }) : null;
      item.qty = item.repeated ? Math.round(num(raw.qty, { min: 1, max: 1000, fallback: 1 })) : null;
      item.vertical = raw.vertical === true;
      item.group = text(raw.group, 60);
      item.watts = numOrNull(raw.watts, { min: 0 });
      item.cat = raw.cat === 'power' ? 'power' : 'control';
      item.mounting = text(raw.mounting, 20);
      item.source = text(raw.source, 20);
      item.note = text(raw.note, 1000);
      if (raw.shape === 'round') item.shape = 'round';
      if (raw.zone === 'door') {
        item.zone = 'door';
        item.rear = numOrNull(raw.rear, { min: 0 });
      }
    }
    // Boîtier de la pièce (absent = premier boîtier)
    const box = text(raw.box, 40);
    if (box && box !== MAIN_BOX) item.box = box;
    return item;
  });
}

/** Boîtiers supplémentaires (panel_layouts.boxes): ids uniques, nombres bornés. */
export function sanitizeBoxes(input) {
  if (!Array.isArray(input)) throw new Error('Liste de boîtiers invalide');
  if (input.length > MAX_BOXES - 1) throw new Error(`Trop de boîtiers (maximum ${MAX_BOXES})`);
  const seen = new Set([MAIN_BOX]);
  return input.map((raw, index) => {
    const id = text(raw?.id, 40);
    if (!id || seen.has(id)) throw new Error(`Boîtier ${index + 2}: identifiant invalide`);
    seen.add(id);
    if (raw.orientation != null && !ORIENTATIONS.includes(raw.orientation)) throw new Error(`Boîtier ${index + 2}: orientation invalide`);
    return newBox({
      id,
      label: text(raw.label, 80),
      enclosure_code: text(raw.enclosure_code, 120),
      orientation: raw.orientation,
      hinge_side: raw.hinge_side,
      door_count: raw.door_count,
      plate_width_mm: num(raw.plate_width_mm, { min: 50, fallback: 600 }),
      plate_height_mm: num(raw.plate_height_mm, { min: 50, fallback: 600 }),
      door_rear_depth_mm: num(raw.door_rear_depth_mm, { min: 0, max: 2000 }),
      gap_mm: num(raw.gap_mm, { min: 0, max: 5000 }),
    });
  });
}

export function sanitizeLayoutFields(input) {
  const out = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(input, k);
  if (has('name')) {
    const name = text(input.name, 120);
    if (!name) throw new Error('Le nom de la disposition est requis');
    out.name = name;
  }
  for (const k of ['project_code', 'client_name', 'submission_number', 'work_order_number', 'enclosure_code']) {
    if (has(k)) out[k] = text(input[k], 120);
  }
  if (has('notes')) out.notes = text(input.notes, 4000);
  if (has('orientation')) {
    if (!ORIENTATIONS.includes(input.orientation)) throw new Error('Orientation invalide');
    out.orientation = input.orientation;
  }
  if (has('hinge_side')) {
    if (!['left', 'right'].includes(input.hinge_side)) throw new Error('Côté de charnière invalide');
    out.hinge_side = input.hinge_side;
  }
  if (has('door_count')) out.door_count = Number(input.door_count) === 2 ? 2 : 1;
  if (has('status')) {
    if (!['draft', 'approved'].includes(input.status)) throw new Error('Statut invalide');
    out.status = input.status;
  }
  if (has('plate_width_mm')) out.plate_width_mm = num(input.plate_width_mm, { min: 50, fallback: 600 });
  if (has('plate_height_mm')) out.plate_height_mm = num(input.plate_height_mm, { min: 50, fallback: 600 });
  if (has('margin_mm')) out.margin_mm = num(input.margin_mm, { min: 0, max: 500 });
  if (has('spare_percent')) out.spare_percent = num(input.spare_percent, { min: 0, max: 200 });
  if (has('door_rear_depth_mm')) out.door_rear_depth_mm = num(input.door_rear_depth_mm, { min: 0, max: 2000 });
  if (has('snap_mm')) out.snap_mm = num(input.snap_mm, { min: 0, max: 100, fallback: 5 });
  for (const k of ['avail_width_mm', 'avail_height_mm', 'avail_depth_mm']) {
    if (has(k)) out[k] = numOrNull(input[k], { min: 0 });
  }
  if (has('delta_t')) out.delta_t = numOrNull(input.delta_t, { min: 0, max: 100 });
  if (has('submission_id')) out.submission_id = input.submission_id == null ? null : parseInt(input.submission_id, 10) || null;
  if (has('work_order_id')) out.work_order_id = input.work_order_id == null ? null : parseInt(input.work_order_id, 10) || null;
  if (has('items')) out.items = sanitizeItems(input.items);
  if (has('boxes')) out.boxes = sanitizeBoxes(input.boxes);
  return out;
}

const PENDING_GAP = 40;   // distance entre le fond et la zone « à placer »
const PENDING_ROW = 900;  // largeur max d'une rangée de la zone « à placer »
const MAX_PER_LINE = 60;  // garde-fou: instances créées pour une seule ligne

const ON_PLATE = ['din', 'backplate'];
const MOUNT_LABELS = { door: 'Porte', wall: 'Paroi', field: 'Terrain', accessory: 'Accessoire' };

/** Fiches panel_specs des codes d'une liste de lignes, par code. */
export async function loadSpecsForLines(lines) {
  const wanted = [...new Set(lines.map((l) => l.code).filter(Boolean))];
  const specs = {};
  for (let i = 0; i < wanted.length; i += 200) {
    const { data, error } = await supabaseAdmin
      .from('panel_specs').select('*').in('product_code', wanted.slice(i, i + 200));
    if (error) throw error;
    (data || []).forEach((s) => { specs[s.product_code] = s; });
  }
  return specs;
}

/**
 * Boîtiers de la disposition d'après les lignes de la soumission: un boîtier par UNITÉ de
 * boîtier dont la fiche est complète (fond de panneau + profondeur utile), debout, fond = fond
 * de panneau de la fiche. Le premier devient le boîtier principal (colonnes), les autres vont
 * dans `boxes`. Sans boîtier complet: un seul boîtier vide de 600 × 600.
 * Renvoie une liste PanelBox (id 'main', 'b1', 'b2'…), au plus MAX_BOXES.
 */
export function enclosureBoxesFromLines(lines, specs) {
  const boxes = [];
  for (const line of lines) {
    const spec = line.code ? specs[line.code] : null;
    if (!spec || !spec.active || spec.kind !== 'enclosure' || !isEnclosureComplete(spec)) continue;
    const qty = Math.max(1, Math.round(parseFloat(line.quantity) || 1));
    const { plate } = enclosureAsInstalled(spec, 'portrait');
    for (let k = 0; k < qty && boxes.length < MAX_BOXES; k++) {
      boxes.push(newBox({
        id: boxes.length === 0 ? MAIN_BOX : `b${boxes.length}`,
        enclosure_code: spec.product_code,
        plate_width_mm: Math.max(50, plate.w),
        plate_height_mm: Math.max(50, plate.h),
      }));
    }
  }
  if (boxes.length === 0) boxes.push(newBox({ id: MAIN_BOX }));
  return boxes;
}

/** Zone « à placer » d'une liste de boîtiers: à droite du DERNIER (fond et porte). */
export function pendingTargetFor(boxes, specs) {
  const frames = boxFrames(boxes, (code) => specs[code] || null);
  const last = frames[frames.length - 1];
  return { plateWidth: last.plate.w, doorWidth: last.door.w, boxId: last.box.id };
}

/**
 * Classe les lignes de matériel (soumission ou BT) selon les fiches « Panneau virtuel »:
 *  - sur le fond (rail DIN / vissé, fiche complète) → une pièce par unité, déposée dans la
 *    zone « à placer » à DROITE du fond (une pièce répétée = une seule pièce, quantité = qté);
 *  - hors fond (porte, paroi, terrain, accessoire) → liste du rapport;
 *  - dimensions manquantes → liste du rapport;
 *  - case « Panneau virtuel » non cochée → ignorée, mais comptée.
 * lines: [{ code, description, quantity }].
 * target: { plateWidth, doorWidth, boxId } = boîtier qui reçoit la zone « à placer » (le dernier);
 *         un nombre = largeur du fond d'une disposition à un seul boîtier (compatibilité).
 * specs: fiches déjà chargées (sinon lues ici). Renvoie { items, report }.
 */
export async function buildItemsFromLines(lines, target = 600, specs = null) {
  const t = typeof target === 'number' || target == null
    ? { plateWidth: target || 600, doorWidth: (target || 600) + 2 * DOOR_ESTIMATE_MARGIN, boxId: MAIN_BOX }
    : target;
  const plateWidth = t.plateWidth;
  const boxId = t.boxId && t.boxId !== MAIN_BOX ? t.boxId : null;
  const loaded = specs || await loadSpecsForLines(lines);

  const items = [];
  const report = { placed: 0, off_plate: [], missing: [], ignored: [], enclosures: [] };
  let x = plateWidth + PENDING_GAP;
  let y = 0;
  let rowH = 0;
  let seq = 0;
  // Zone « à placer » de la porte (repère de la porte du boîtier cible)
  const doorLeft = t.doorWidth + PENDING_GAP;
  let doorX = doorLeft;
  let doorY = 0;
  let doorRowH = 0;
  const place = (w, h) => {
    if (x > plateWidth + PENDING_GAP && x + w > plateWidth + PENDING_GAP + PENDING_ROW) {
      x = plateWidth + PENDING_GAP;
      y += rowH + 20;
      rowH = 0;
    }
    const at = { x, y };
    x += w + 15;
    rowH = Math.max(rowH, h);
    return at;
  };
  const withBox = (item) => (boxId ? { ...item, box: boxId } : item);

  for (const line of lines) {
    const qty = Math.max(1, Math.round(parseFloat(line.quantity) || 1));
    const entry = { code: line.code || '', description: line.description || '', quantity: qty };
    const spec = line.code ? loaded[line.code] : null;
    if (!spec || !spec.active) { report.ignored.push(entry); continue; }
    if (spec.kind === 'enclosure') { report.enclosures.push({ ...entry, complete: isEnclosureComplete(spec) }); continue; }
    if (!spec.mounting) { report.missing.push(entry); continue; }
    if (!ON_PLATE.includes(spec.mounting)) {
      report.off_plate.push({ ...entry, mounting: spec.mounting, mounting_label: MOUNT_LABELS[spec.mounting] || 'Montage à préciser' });
      if (spec.mounting === 'door') {
        // Pièces de porte: déposées à DROITE de la porte (repère de la porte), prêtes à placer
        const count = Math.min(qty, MAX_PER_LINE);
        for (let k = 0; k < count; k++) {
          const item = doorItemFromSpec(spec, { id: `door${seq++}`, description: line.description });
          if (doorX + item.w > doorLeft + PENDING_ROW && doorX > doorLeft) { doorX = doorLeft; doorY += doorRowH + 20; doorRowH = 0; }
          items.push(withBox({ ...item, x: doorX, y: doorY }));
          doorX += item.w + 15;
          doorRowH = Math.max(doorRowH, item.h);
        }
        report.door = (report.door || 0) + count;
      }
      continue;
    }
    if (!isSpecPlaceable(spec)) { report.missing.push(entry); continue; }

    const count = spec.is_repeated ? 1 : Math.min(qty, MAX_PER_LINE);
    for (let k = 0; k < count; k++) {
      const item = itemFromSpec(spec, { id: `imp${seq++}`, description: line.description, quantity: qty });
      items.push(withBox({ ...item, ...place(item.w, item.h) }));
    }
    report.placed += count;
    if (!spec.is_repeated && qty > count) report.truncated = (report.truncated || 0) + (qty - count);
  }
  return { items, report };
}

/** Lignes de matériel d'une soumission (submissions.items) → [{ code, description, quantity }]. */
export function linesFromSubmission(sub) {
  return (Array.isArray(sub?.items) ? sub.items : []).map((it) => ({
    code: it?.product_id ? String(it.product_id).trim() : '',
    description: it?.description || '',
    quantity: it?.quantity,
  }));
}

/**
 * Recalcule le rapport d'import d'une disposition liée à une soumission, selon les fiches
 * telles qu'elles sont MAINTENANT, et l'écrit dans panel_layouts.import_report.
 * Ne touche ni aux pièces ni à la version (aucun conflit avec la sauvegarde automatique).
 */
export async function refreshImportReport(layout, lines) {
  const { report } = await buildItemsFromLines(lines, parseFloat(layout.plate_width_mm) || 600);
  const previous = layout.import_report && typeof layout.import_report === 'object' ? layout.import_report : {};
  const next = {
    ...report,
    source: 'submission',
    number: layout.submission_number || previous.number || null,
    lines: lines.length,
    imported_at: previous.imported_at || null,
    refreshed_at: new Date().toISOString(),
  };
  const { error } = await supabaseAdmin.from('panel_layouts').update({ import_report: next }).eq('id', layout.id);
  if (error) throw error;
  return next;
}

const SNAPSHOT_SKIP = ['id', 'created_at', 'updated_at', 'user_id', 'version', 'status'];
const VERSIONS_KEPT = 20;

/**
 * Copie une disposition (ligne complète de panel_layouts) dans panel_layout_versions.
 * Garde les 20 versions les plus récentes. Lance en cas d'échec de la copie.
 */
export async function snapshotLayout(row, { reason = 'manual', label = null, userId = null } = {}) {
  const snapshot = {};
  Object.keys(row).forEach((k) => { if (!SNAPSHOT_SKIP.includes(k)) snapshot[k] = row[k]; });
  const { data, error } = await supabaseAdmin
    .from('panel_layout_versions')
    .insert({ layout_id: row.id, layout_version: row.version, reason, label: text(label, 200), snapshot, user_id: userId })
    .select('id, layout_version, reason, label, created_at')
    .single();
  if (error) throw error;

  // Élagage (best-effort)
  try {
    const { data: all, error: listErr } = await supabaseAdmin
      .from('panel_layout_versions').select('id').eq('layout_id', row.id)
      .order('created_at', { ascending: false }).range(VERSIONS_KEPT, VERSIONS_KEPT + 200);
    if (listErr) throw listErr;
    if ((all || []).length > 0) {
      const { error: delErr } = await supabaseAdmin.from('panel_layout_versions').delete().in('id', all.map((v) => v.id));
      if (delErr) throw delErr;
    }
  } catch (e) {
    console.error('Élagage panel_layout_versions:', e?.message || e);
  }
  return data;
}

/** Renommage d'un code produit: les dispositions suivent. Best-effort (journalise, ne lance pas). */
export async function renameLayoutCode(oldCode, newCode) {
  try {
    const { error: encErr } = await supabaseAdmin
      .from('panel_layouts').update({ enclosure_code: newCode }).eq('enclosure_code', oldCode);
    if (encErr) console.error('Cascade panel_layouts.enclosure_code:', encErr.message);

    // Boîtiers supplémentaires (panel_layouts.boxes[].enclosure_code)
    const { data: withBoxes, error: boxErr } = await supabaseAdmin
      .from('panel_layouts').select('id, boxes')
      .contains('boxes', JSON.stringify([{ enclosure_code: oldCode }])).limit(1000);
    if (boxErr) console.error('Cascade panel_layouts.boxes (lecture):', boxErr.message);
    for (const row of withBoxes || []) {
      const boxes = (Array.isArray(row.boxes) ? row.boxes : [])
        .map((b) => (b && b.enclosure_code === oldCode ? { ...b, enclosure_code: newCode } : b));
      const { error: updErr } = await supabaseAdmin.from('panel_layouts').update({ boxes }).eq('id', row.id);
      if (updErr) console.error('Cascade panel_layouts.boxes:', updErr.message);
    }

    const { data, error } = await supabaseAdmin
      .from('panel_layouts').select('id, items')
      .contains('items', JSON.stringify([{ product_id: oldCode }])).limit(1000);
    if (error) throw error;
    for (const row of data || []) {
      const items = (Array.isArray(row.items) ? row.items : [])
        .map((it) => (it && it.product_id === oldCode ? { ...it, product_id: newCode } : it));
      const { error: updErr } = await supabaseAdmin.from('panel_layouts').update({ items }).eq('id', row.id);
      if (updErr) console.error('Cascade panel_layouts.items:', updErr.message);
    }
  } catch (e) {
    console.error('Cascade panel_layouts (exception):', e?.message || e);
  }
}
