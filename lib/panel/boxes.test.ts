/**
 * @file lib/panel/boxes.test.ts
 * @description Tests unitaires de lib/panel/boxes.ts (plusieurs boîtiers par disposition):
 *              lecture des boîtiers, cadres côte à côte, réaffectation d'une pièce par sa
 *              position, zone « à placer » qui suit le dernier boîtier.
 *              Lancer: npm test
 * @version 1.0.0
 * @date 2026-12-22
 * @changelog
 *   1.0.0 - Version initiale (Panneau virtuel — plusieurs boîtiers)
 */
import { describe, it, expect } from 'vitest';
import {
  boxesOf, boxIdOf, patchForBox, boxFrames, frameAt, toWorld, reassignByPosition, pendingIdsOf, pendingStrip,
  movePendingToFrame, newBox, newBoxId, boxTitle, MAIN_BOX,
} from './boxes';
import type { LayoutItem, EnclosureSpec } from './layout';

const P = (o: Partial<LayoutItem> & { id: string }): LayoutItem => ({
  kind: 'component', label: o.id, x: 0, y: 0, w: 50, h: 50, d: 50, rot: 0, c: [0, 0, 0, 0], ...o,
});

const LAYOUT = {
  enclosure_code: null, orientation: 'portrait', hinge_side: 'left', door_count: 1,
  plate_width_mm: 600, plate_height_mm: 800, door_rear_depth_mm: 0,
  boxes: [{ id: 'b2', label: 'HMI', plate_width_mm: 200, plate_height_mm: 300, gap_mm: 50 }],
};

const ENCLOSURE: EnclosureSpec = {
  product_code: 'BOX-600', width_mm: 700, height_mm: 900, depth_mm: 250,
  backplate_width_mm: 600, backplate_height_mm: 800, usable_depth_mm: 220,
};
const none = () => null;

describe('boxesOf / patchForBox', () => {
  it('le premier boîtier vient des colonnes, les autres de boxes', () => {
    const boxes = boxesOf(LAYOUT);
    expect(boxes.map((b) => b.id)).toEqual([MAIN_BOX, 'b2']);
    expect(boxes[0].plate_width_mm).toBe(600);
    expect(boxes[1]).toMatchObject({ label: 'HMI', plate_width_mm: 200, plate_height_mm: 300, gap_mm: 50, orientation: 'portrait', door_count: 1 });
  });

  it('une disposition sans boxes = un seul boîtier (données existantes)', () => {
    expect(boxesOf({ plate_width_mm: '500', plate_height_mm: '400' })).toHaveLength(1);
    expect(boxesOf(null)[0].plate_width_mm).toBe(600);
  });

  it('ignore les entrées invalides de boxes', () => {
    expect(boxesOf({ boxes: [null, {}, { id: 'main' }, { id: 'x' }] })).toHaveLength(2);
  });

  it('boxIdOf: absent = premier boîtier', () => {
    expect(boxIdOf(P({ id: 'a' }))).toBe(MAIN_BOX);
    expect(boxIdOf(P({ id: 'a', box: 'b2' }))).toBe('b2');
  });

  it('patchForBox écrit les colonnes pour le premier boîtier, la liste pour les autres', () => {
    expect(patchForBox(LAYOUT, MAIN_BOX, { plate_width_mm: 700, label: 'x', gap_mm: 9 })).toEqual({ plate_width_mm: 700 });
    const p = patchForBox(LAYOUT, 'b2', { enclosure_code: 'BOX-600', gap_mm: 0 });
    expect(p).toEqual({ boxes: [expect.objectContaining({ id: 'b2', label: 'HMI', enclosure_code: 'BOX-600', gap_mm: 0, plate_width_mm: 200 })] });
  });

  it('newBoxId ne réutilise jamais un id existant', () => {
    expect(newBoxId([])).toBe('b1');
    expect(newBoxId([newBox({ id: 'b1' }), newBox({ id: 'b2' })])).toBe('b3');
    expect(newBoxId([newBox({ id: 'b2' })])).toBe('b1');
  });

  it('boxTitle', () => {
    expect(boxTitle(newBox({ id: 'main' }), 0)).toBe('Boîtier 1');
    expect(boxTitle(newBox({ id: 'b2', label: 'HMI' }), 1)).toBe('Boîtier 2 — HMI');
  });
});

describe('boxFrames — boîtiers côte à côte', () => {
  it('un seul boîtier: fond et porte à l\'origine (comme avant)', () => {
    const [f] = boxFrames(boxesOf({ plate_width_mm: 600, plate_height_mm: 800 }), none);
    expect(f.plateOrigin).toEqual({ x: 0, y: 0 });
    expect(f.doorOrigin).toEqual({ x: -40, y: -40 }); // porte estimée: 40 mm de rebord autour du fond
    expect(f.door.estimated).toBe(true);
  });

  it('portes séparées par gap_mm; les fonds sont décalés des rebords', () => {
    const frames = boxFrames(boxesOf(LAYOUT), none);
    // Portes estimées: fond + 40 de chaque côté → porte 1 = 680 de large
    expect(frames[1].doorOrigin.x).toBe(-40 + 680 + 50);
    // Fond 2: porte 2 + rebord 40 → à 40 (rebord droit du 1) + 50 (écart) + 40 (rebord gauche du 2) du bord du fond 1
    expect(frames[1].plateOrigin.x).toBe(600 + 40 + 50 + 40);
    expect(frames[1].plate).toEqual({ w: 200, h: 300 });
  });

  it('avec un boîtier retenu, la porte est son extérieur', () => {
    const frames = boxFrames(boxesOf({ ...LAYOUT, enclosure_code: 'BOX-600' }), (c) => (c === 'BOX-600' ? ENCLOSURE : null));
    expect(frames[0].door).toMatchObject({ w: 700, h: 900, plateX: 50, plateY: 50, estimated: false });
    expect(frames[0].usableDepth).toBe(220);
    expect(frames[0].plateOrigin.x).toBe(0);
    expect(frames[1].doorOrigin.x).toBe(-50 + 700 + 50);
  });

  it('les extérieurs sont alignés en haut; chaque fond est centré derrière sa porte', () => {
    // Boîtier 1 retenu: extérieur 700 × 900 autour d'un fond 600 × 800 (rebord 50). Boîtier 2: porte estimée (rebord 40)
    const frames = boxFrames(boxesOf({ ...LAYOUT, enclosure_code: 'BOX-600' }), (c) => (c === 'BOX-600' ? ENCLOSURE : null));
    expect(frames[0].plateOrigin).toEqual({ x: 0, y: 0 });
    expect(frames[0].doorOrigin).toEqual({ x: -50, y: -50 });
    expect(frames[1].doorOrigin.y).toBe(-50);           // même haut que le boîtier 1
    expect(frames[1].plateOrigin.y).toBe(-50 + 40);     // fond 2 centré derrière sa porte, 10 mm plus haut que le fond 1
    // Un petit boîtier (HMI 400 × 400 à côté d'un 600 × 760): même haut, fond plus bas que celui du grand
    const hmi = boxFrames(boxesOf({
      ...LAYOUT, enclosure_code: 'BOX-600', boxes: [{ id: 'b2', plate_width_mm: 370, plate_height_mm: 370, gap_mm: 0 }],
    }), (c) => (c === 'BOX-600' ? ENCLOSURE : null));
    expect(hmi[1].doorOrigin.y).toBe(hmi[0].doorOrigin.y);
    expect(hmi[1].plateOrigin.y).toBe(-50 + 40);
  });

  it('frameAt trouve le boîtier sous un point (fond ou porte)', () => {
    const frames = boxFrames(boxesOf(LAYOUT), none);
    expect(frameAt(frames, 'plate', { x: 100, y: 100 })?.box.id).toBe(MAIN_BOX);
    expect(frameAt(frames, 'plate', { x: 750, y: 100 })?.box.id).toBe('b2');
    expect(frameAt(frames, 'plate', { x: 650, y: 100 })).toBeNull(); // dans l'écart
    expect(frameAt(frames, 'door', { x: 700, y: 10 })?.box.id).toBe('b2');
  });

  it('toWorld décale une pièce selon son boîtier et sa zone', () => {
    const frames = boxFrames(boxesOf(LAYOUT), none);
    expect(toWorld(P({ id: 'a', x: 10, y: 20 }), frames)).toMatchObject({ x: 10, y: 20 });
    expect(toWorld(P({ id: 'b', x: 10, y: 20, box: 'b2' }), frames)).toMatchObject({ x: 740, y: 20 });
    expect(toWorld(P({ id: 'c', x: 10, y: 20, box: 'b2', zone: 'door' }), frames)).toMatchObject({ x: 700, y: -20 });
  });
});

describe('reassignByPosition — la pièce appartient au fond qui la recouvre le plus', () => {
  const frames = boxFrames(boxesOf(LAYOUT), none);

  it('une pièce glissée sur le 2e fond change de boîtier, sans bouger à l\'écran', () => {
    const items = [P({ id: 'a', x: 760, y: 100 })]; // repère du 1er fond: au-dessus du 2e fond (730..930)
    const out = reassignByPosition(items, ['a'], frames);
    expect(out[0].box).toBe('b2');
    expect(out[0]).toMatchObject({ x: 30, y: 100 });
    expect(toWorld(out[0], frames)).toMatchObject({ x: 760, y: 100 });
  });

  it('retour sur le 1er fond: box redevient absent', () => {
    const items = [P({ id: 'a', x: -600, y: 100, box: 'b2' })]; // monde: 130
    const out = reassignByPosition(items, ['a'], frames);
    expect(out[0].box).toBeUndefined();
    expect(out[0].x).toBe(130);
  });

  it('une pièce sur aucun fond va au DERNIER boîtier (zone « à placer »)', () => {
    const items = [P({ id: 'a', x: 1200, y: 0 })];
    const out = reassignByPosition(items, ['a'], frames);
    expect(out[0].box).toBe('b2');
    expect(out[0].x).toBe(1200 - 730);
  });

  it('une pièce à cheval va au fond qui la recouvre le plus', () => {
    // 50 de large, de 700 à 750: 20 mm sur le 2e fond (730..), rien sur le 1er (..600) → b2
    const out = reassignByPosition([P({ id: 'a', x: 700, y: 10 })], ['a'], frames);
    expect(out[0].box).toBe('b2');
  });

  it('pièce de porte: on compare aux portes', () => {
    // Porte 1 à -40 (estimée), porte 2 à 690: une pièce à 700 (repère porte 1) est à 660 à l'écran → 20 mm sur la porte 2
    const out = reassignByPosition([P({ id: 'd', x: 700, y: 10, zone: 'door' })], ['d'], frames);
    expect(out[0].box).toBe('b2');
    expect(out[0].x).toBe(660 - 690);
  });

  it('un seul boîtier ou pièce non listée: rien ne change', () => {
    const one = boxFrames(boxesOf({}), none);
    const items = [P({ id: 'a', x: 2000 })];
    expect(reassignByPosition(items, ['a'], one)).toBe(items);
    expect(reassignByPosition(items, [], frames)[0]).toBe(items[0]);
  });
});

describe('zone « à placer »', () => {
  const frames = boxFrames(boxesOf(LAYOUT), none);

  it('pendingIdsOf: pièces du boîtier qui ne touchent pas son fond / sa porte', () => {
    const items = [
      P({ id: 'on', x: 10, y: 10 }), P({ id: 'off', x: 700, y: 10 }),
      P({ id: 'on2', x: 10, y: 10, box: 'b2' }), P({ id: 'door-off', x: 400, y: 0, box: 'b2', zone: 'door' }),
    ];
    expect(pendingIdsOf(frames[0], items)).toEqual(['off']);
    expect(pendingIdsOf(frames[1], items)).toEqual(['door-off']);
  });

  it('pendingStrip dépose en rangées à droite du cadre, sous ce qui attend déjà', () => {
    const existing = [P({ id: 'e', x: 240, y: 0, w: 100, h: 60, box: 'b2' })];
    const out = pendingStrip(frames[1], 'plate', existing, [P({ id: 'n1', w: 500 }), P({ id: 'n2', w: 300 }), P({ id: 'n3', w: 500 })]);
    expect(out[0]).toMatchObject({ x: 240, y: 80, box: 'b2' });
    expect(out[1]).toMatchObject({ x: 755, y: 80 });
    expect(out[2]).toMatchObject({ x: 240, y: 150 }); // nouvelle rangée (900 mm max)
  });

  it('pendingStrip sur le premier boîtier: box absent', () => {
    const out = pendingStrip(frames[0], 'door', [], [P({ id: 'n1' })]);
    expect(out[0].box).toBeUndefined();
    expect(out[0].x).toBe(680 + 40);
  });

  it('movePendingToFrame garde la distance au bord droit du cadre', () => {
    const items = [P({ id: 'p', x: 640, y: 0 }), P({ id: 'placed', x: 10, y: 10 })];
    const out = movePendingToFrame(items, ['p'], frames[0], frames[1]);
    expect(out[0]).toMatchObject({ x: 240, box: 'b2' });
    expect(out[1]).toBe(items[1]);
  });
});
