/**
 * @file lib/panel/boxes.ts
 * @description Panneau virtuel — PLUSIEURS BOÎTIERS dans une même disposition (panneau
 *              principal + panneau HMI, deux panneaux jumelés…). Module PUR, testé
 *              (lib/panel/boxes.test.ts).
 *              - Le PREMIER boîtier (« main ») est décrit par les colonnes de panel_layouts
 *                (enclosure_code, orientation, hinge_side, door_count, plate_*_mm,
 *                door_rear_depth_mm); les suivants sont dans panel_layouts.boxes (JSONB).
 *                boxesOf() les rend sous une seule forme (PanelBox[]).
 *              - Chaque pièce porte `box` (id du boîtier; absent = premier boîtier). Ses x / y
 *                restent dans le repère de SON boîtier (fond ou porte): rien ne change pour
 *                les calculs de layout.ts, appelés boîtier par boîtier.
 *              - boxFrames(): les boîtiers côte à côte, dans l'ordre, séparés par `gap_mm`
 *                (écart entre les extérieurs; 0 = jumelés). Vue Fond: les fonds sont décalés
 *                en x selon les rebords des boîtiers; vue Porte: les portes. Le haut de chaque
 *                boîtier est à y = 0.
 *              - reassignByPosition(): après un glisser, une pièce appartient au boîtier dont le
 *                fond (ou la porte) la recouvre le plus; une pièce sur aucun fond va au DERNIER
 *                boîtier (la zone « à placer » est à droite de la rangée).
 *              - pendingStrip(): rangées de pièces « à placer » à droite du dernier boîtier.
 * @version 1.1.0
 * @date 2026-12-22
 * @changelog
 *   1.1.0 - boxFrames(): les EXTÉRIEURS des boîtiers sont alignés en haut (comme installés côte à côte);
 *           chaque fond est centré derrière sa porte, en hauteur comme en largeur. Avant, les fonds
 *           étaient alignés en haut et les boîtiers de tailles différentes paraissaient décalés
 *   1.0.0 - Version initiale (Panneau virtuel — plusieurs boîtiers)
 */
import {
  doorGeometry, doorSeam, seamOnPlate, enclosureAsInstalled, itemBox, overlaps,
  type LayoutItem, type Plate, type DoorGeometry, type Seam, type EnclosureSpec, type Orientation, type HingeSide, type Box,
} from './layout';

export const MAIN_BOX = 'main';
export const MAX_BOXES = 6;
export const PENDING_GAP = 40;   // distance entre le bord du dernier boîtier et la zone « à placer »
export const PENDING_ROW = 900;  // largeur max d'une rangée de la zone « à placer »

export interface PanelBox {
  id: string;
  /** Nom court (« HMI », « Moteurs »); null pour le premier boîtier */
  label: string | null;
  enclosure_code: string | null;
  orientation: Orientation;
  hinge_side: HingeSide;
  door_count: 1 | 2;
  plate_width_mm: number;
  plate_height_mm: number;
  /** Profondeur minimale derrière la porte (si aucune pièce de porte ne la donne) */
  door_rear_depth_mm: number;
  /** Écart (mm) entre ce boîtier et celui à sa gauche; sans effet sur le premier */
  gap_mm: number;
}

/** Colonnes de panel_layouts qui décrivent le premier boîtier. */
export const MAIN_BOX_FIELDS = [
  'enclosure_code', 'orientation', 'hinge_side', 'door_count', 'plate_width_mm', 'plate_height_mm', 'door_rear_depth_mm',
] as const;

export type LayoutLike = Record<string, unknown> & { boxes?: unknown };

const r1 = (n: number) => Math.round(n * 10) / 10;
const num = (v: unknown, fallback: number): number => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return Number.isFinite(n) ? n : fallback;
};
const text = (v: unknown): string | null => {
  const s = v == null ? '' : String(v).trim();
  return s === '' ? null : s;
};
const ORIENTATIONS: Orientation[] = ['portrait', 'landscape', 'side_left', 'side_right'];

/** Boîtier supplémentaire avec des valeurs sûres. */
export function newBox(partial: Partial<PanelBox> & { id: string }): PanelBox {
  return {
    id: partial.id,
    label: text(partial.label),
    enclosure_code: text(partial.enclosure_code),
    orientation: ORIENTATIONS.includes(partial.orientation as Orientation) ? (partial.orientation as Orientation) : 'portrait',
    hinge_side: partial.hinge_side === 'right' ? 'right' : 'left',
    door_count: Number(partial.door_count) === 2 ? 2 : 1,
    plate_width_mm: Math.max(50, num(partial.plate_width_mm, 600)),
    plate_height_mm: Math.max(50, num(partial.plate_height_mm, 600)),
    door_rear_depth_mm: Math.max(0, num(partial.door_rear_depth_mm, 0)),
    gap_mm: Math.max(0, num(partial.gap_mm, 0)),
  };
}

/** Identifiant libre d'un boîtier supplémentaire (b + base 36). */
export function newBoxId(existing: PanelBox[] = []): string {
  const taken = new Set(existing.map((b) => b.id));
  let k = 1;
  while (taken.has(`b${k}`)) k += 1;
  return `b${k}`;
}

/** Tous les boîtiers de la disposition, le premier (colonnes) puis les autres (panel_layouts.boxes). */
export function boxesOf(layout: LayoutLike | null | undefined): PanelBox[] {
  const l = layout || {};
  const main: PanelBox = {
    id: MAIN_BOX,
    label: null,
    enclosure_code: text(l.enclosure_code),
    orientation: ORIENTATIONS.includes(l.orientation as Orientation) ? (l.orientation as Orientation) : 'portrait',
    hinge_side: l.hinge_side === 'right' ? 'right' : 'left',
    door_count: Number(l.door_count) === 2 ? 2 : 1,
    plate_width_mm: num(l.plate_width_mm, 600),
    plate_height_mm: num(l.plate_height_mm, 600),
    door_rear_depth_mm: num(l.door_rear_depth_mm, 0),
    gap_mm: 0,
  };
  const extra = Array.isArray(l.boxes) ? (l.boxes as Partial<PanelBox>[]) : [];
  return [main, ...extra.filter((b) => b && typeof b === 'object' && text(b.id) && text(b.id) !== MAIN_BOX).map((b) => newBox({ ...b, id: String(b.id) }))];
}

/** Boîtier d'une pièce (absent = premier boîtier). */
export const boxIdOf = (item: Pick<LayoutItem, 'box'>): string => item.box || MAIN_BOX;

/**
 * Changement des réglages d'UN boîtier → champs à écrire dans la disposition: les colonnes
 * pour le premier boîtier, la liste `boxes` pour les autres. `label` et `gap_mm` n'existent
 * pas sur le premier boîtier.
 */
export function patchForBox(layout: LayoutLike, boxId: string, patch: Partial<PanelBox>): Record<string, unknown> {
  if (boxId === MAIN_BOX) {
    const out: Record<string, unknown> = {};
    MAIN_BOX_FIELDS.forEach((k) => { if (Object.prototype.hasOwnProperty.call(patch, k)) out[k] = patch[k]; });
    return out;
  }
  const boxes = boxesOf(layout).slice(1);
  return { boxes: boxes.map((b) => (b.id === boxId ? newBox({ ...b, ...patch, id: b.id }) : b)) };
}

// ---------- Cadres: les boîtiers côte à côte ----------

export interface BoxFrame {
  box: PanelBox;
  index: number;
  plate: Plate;
  enclosure: EnclosureSpec | null;
  installed: ReturnType<typeof enclosureAsInstalled> | null;
  door: DoorGeometry;
  seam: Seam | null;
  plateSeam: Seam | null;
  usableDepth: number | null;
  /** Origine du FOND de ce boîtier dans la vue Fond (mm, repère commun) */
  plateOrigin: { x: number; y: number };
  /** Origine de la PORTE de ce boîtier dans la vue Porte (mm, repère commun) */
  doorOrigin: { x: number; y: number };
}

export type Zone = 'plate' | 'door';
export const zoneOf = (item: Pick<LayoutItem, 'zone'>): Zone => (item.zone === 'door' ? 'door' : 'plate');

/**
 * Place les boîtiers côte à côte, comme installés au mur: les extérieurs (portes) sont alignés
 * en HAUT et se suivent avec `gap_mm` entre eux. Chaque fond est centré derrière sa porte (en
 * largeur et en hauteur), donc l'écart dessiné entre deux fonds comprend les rebords des boîtiers,
 * et un petit boîtier a son fond plus bas que celui d'un grand. Le premier fond reste à (0, 0):
 * une disposition à un seul boîtier est dessinée exactement comme avant.
 */
export function boxFrames(boxes: PanelBox[], findEnclosure: (code: string) => EnclosureSpec | null | undefined): BoxFrame[] {
  const frames: BoxFrame[] = [];
  let doorX = 0;
  let firstPlateX = 0;
  let doorY = 0;
  boxes.forEach((box, index) => {
    const plate: Plate = { w: num(box.plate_width_mm, 600), h: num(box.plate_height_mm, 600) };
    const enclosure = box.enclosure_code ? findEnclosure(box.enclosure_code) || null : null;
    const installed = enclosure ? enclosureAsInstalled(enclosure, box.orientation) : null;
    const door = doorGeometry(plate, installed?.ext);
    const seam = doorSeam(door, box.door_count, box.orientation);
    const plateSeam = seamOnPlate(seam, door);
    const usable = enclosure ? num(enclosure.usable_depth_mm, 0) : 0;
    if (index > 0) doorX += num(box.gap_mm, 0);
    if (index === 0) { firstPlateX = door.plateX; doorY = -door.plateY; }
    frames.push({
      box, index, plate, enclosure, installed, door, seam, plateSeam,
      usableDepth: usable > 0 ? usable : null,
      plateOrigin: { x: r1(doorX + door.plateX - firstPlateX), y: r1(doorY + door.plateY) },
      doorOrigin: { x: r1(doorX - firstPlateX), y: r1(doorY) },
    });
    doorX += door.w;
  });
  return frames;
}

export const frameOf = (frames: BoxFrame[], boxId: string): BoxFrame | undefined => frames.find((f) => f.box.id === boxId);
export const lastFrame = (frames: BoxFrame[]): BoxFrame => frames[frames.length - 1];

/** Origine (repère commun) du cadre d'une pièce: son fond ou sa porte. */
export function originFor(frame: BoxFrame, zone: Zone): { x: number; y: number } {
  return zone === 'door' ? frame.doorOrigin : frame.plateOrigin;
}

/** Rectangle (repère commun) du fond ou de la porte d'un cadre. */
export function frameRect(frame: BoxFrame, zone: Zone): Box {
  const o = originFor(frame, zone);
  return zone === 'door' ? { x: o.x, y: o.y, w: frame.door.w, h: frame.door.h } : { x: o.x, y: o.y, w: frame.plate.w, h: frame.plate.h };
}

/** Copie d'une pièce dans le repère commun (pour dessiner tous les boîtiers ensemble). */
export function toWorld(item: LayoutItem, frames: BoxFrame[]): LayoutItem {
  const frame = frameOf(frames, boxIdOf(item)) || lastFrame(frames);
  const o = originFor(frame, zoneOf(item));
  return o.x === 0 && o.y === 0 ? item : { ...item, x: r1(item.x + o.x), y: r1(item.y + o.y) };
}

/** Cadre dont le fond (ou la porte) contient le point, ou null. */
export function frameAt(frames: BoxFrame[], zone: Zone, p: { x: number; y: number }): BoxFrame | null {
  for (const f of frames) {
    const r = frameRect(f, zone);
    if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) return f;
  }
  return null;
}

const overlapArea = (a: Box, b: Box) => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
};

/**
 * Après un déplacement: chaque pièce listée va au boîtier dont le fond (ou la porte, pour une
 * pièce de porte) la recouvre le plus. Une pièce sur aucun fond va au DERNIER boîtier: la zone
 * « à placer » est toujours à droite de la rangée. Les x / y sont convertis dans le repère du
 * nouveau boîtier: la pièce ne bouge pas à l'écran. Un seul boîtier: rien ne change.
 */
export function reassignByPosition(items: LayoutItem[], ids: Iterable<string>, frames: BoxFrame[]): LayoutItem[] {
  if (frames.length < 2) return items;
  const set = new Set(ids);
  const last = lastFrame(frames);
  return items.map((item) => {
    if (!set.has(item.id)) return item;
    const zone = zoneOf(item);
    const current = frameOf(frames, boxIdOf(item)) || last;
    const world = toWorld(item, frames);
    const wb = itemBox(world);
    let best: BoxFrame | null = null;
    let bestArea = 0;
    for (const f of frames) {
      const area = overlapArea(wb, frameRect(f, zone));
      if (area > bestArea) { best = f; bestArea = area; }
    }
    const target = best || last;
    if (target.box.id === current.box.id) return item;
    const o = originFor(target, zone);
    return { ...item, box: target.box.id === MAIN_BOX ? undefined : target.box.id, x: r1(world.x - o.x), y: r1(world.y - o.y) };
  });
}

/** Pièces d'un boîtier (fond ET porte). */
export const itemsOfBox = (items: LayoutItem[], boxId: string) => items.filter((i) => boxIdOf(i) === boxId);

/** Pièces « à placer » d'un boîtier: celles qui ne touchent pas son fond (ou sa porte). */
export function pendingIdsOf(frame: BoxFrame, items: LayoutItem[]): string[] {
  const plateBox: Box = { x: 0, y: 0, w: frame.plate.w, h: frame.plate.h };
  const doorBox: Box = { x: 0, y: 0, w: frame.door.w, h: frame.door.h };
  return items
    .filter((i) => boxIdOf(i) === frame.box.id && !overlaps(itemBox(i), zoneOf(i) === 'door' ? doorBox : plateBox))
    .map((i) => i.id);
}

/**
 * Dépose des pièces dans la zone « à placer » d'un boîtier (à droite de son fond ou de sa porte),
 * en rangées, sous les pièces « à placer » déjà là. Renvoie les pièces positionnées (repère du
 * boîtier, `box` ajusté). `existing` = pièces du boîtier déjà en attente dans cette zone.
 */
export function pendingStrip(frame: BoxFrame, zone: Zone, existing: LayoutItem[], toAdd: LayoutItem[]): LayoutItem[] {
  const left = (zone === 'door' ? frame.door.w : frame.plate.w) + PENDING_GAP;
  let y = existing
    .filter((i) => zoneOf(i) === zone && i.x >= left - PENDING_GAP)
    .reduce((max, i) => { const b = itemBox(i); return Math.max(max, b.y + b.h + 20); }, 0);
  let x = left;
  let rowH = 0;
  return toAdd.map((item) => {
    const b = itemBox(item);
    if (x > left && x + b.w > left + PENDING_ROW) { x = left; y += rowH + 20; rowH = 0; }
    const at: LayoutItem = { ...item, x: r1(x), y: r1(y), box: frame.box.id === MAIN_BOX ? undefined : frame.box.id };
    x += b.w + 15;
    rowH = Math.max(rowH, b.h);
    return at;
  });
}

/**
 * Les pièces « à placer » suivent le dernier boîtier: quand il change (boîtier ajouté ou retiré),
 * elles passent dans le repère du nouveau dernier boîtier en gardant leur distance au bord droit
 * de son fond (ou de sa porte).
 */
export function movePendingToFrame(items: LayoutItem[], pendingIds: Iterable<string>, from: BoxFrame, to: BoxFrame): LayoutItem[] {
  if (from.box.id === to.box.id) return items;
  const set = new Set(pendingIds);
  return items.map((i) => {
    if (!set.has(i.id) || boxIdOf(i) !== from.box.id) return i;
    const zone = zoneOf(i);
    const fromW = zone === 'door' ? from.door.w : from.plate.w;
    const toW = zone === 'door' ? to.door.w : to.plate.w;
    if (i.x < fromW) return i; // pas à droite du cadre: on la laisse (elle dépasse, elle reviendra)
    return { ...i, x: r1(i.x - fromW + toW), box: to.box.id === MAIN_BOX ? undefined : to.box.id };
  });
}

/** Libellé court d'un boîtier: « Boîtier 1 », « Boîtier 2 — HMI ». */
export function boxTitle(box: PanelBox, index: number): string {
  return `Boîtier ${index + 1}${box.label ? ` — ${box.label}` : ''}`;
}
