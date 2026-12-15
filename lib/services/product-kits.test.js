/**
 * @file lib/services/product-kits.test.js
 * @description Tests du service « produits assemblés » sur une base SIMULÉE (client Supabase factice,
 *              chaînable: from / select / in / eq / order / maybeSingle). Vérifie le chargement des kits,
 *              le remplacement d'une ligne de kit par ses composantes, la tolérance à la migration absente
 *              et la fiche (coûtant total, assemblable).
 * @version 1.0.0
 * @date 2026-12-15
 * @changelog
 *   1.0.0 - Version initiale
 */
import { describe, it, expect, vi } from 'vitest';

// Le service importe le client admin (qui exige les variables d'environnement): remplacé par un client vide,
// chaque appel reçoit ici explicitement la base simulée.
vi.mock('../supabaseAdmin', () => ({ supabaseAdmin: null }));

import { loadKits, expandMaterialsWithKits, expandQuantityMapWithKits, kitSummary, isMissingSchema } from './product-kits';

/** Client Supabase factice: filtres .in / .eq appliqués en mémoire, le reste ignoré. */
function fakeDb(tables, { missingTables = [] } = {}) {
  const builder = (table) => {
    let rows = tables[table] || [];
    const missing = missingTables.includes(table);
    const api = {
      select() { return api; },
      order() { return api; },
      limit() { return api; },
      in(col, vals) { rows = rows.filter((r) => vals.includes(r[col])); return api; },
      eq(col, val) { rows = rows.filter((r) => r[col] === val); return api; },
      maybeSingle() { return Promise.resolve(missing ? { data: null, error: { code: '42P01', message: `relation "${table}" does not exist` } } : { data: rows[0] || null, error: null }); },
      then(resolve) {
        return Promise.resolve(missing
          ? { data: null, error: { code: '42P01', message: `relation "${table}" does not exist` } }
          : { data: rows, error: null }).then(resolve);
      },
    };
    return api;
  };
  return { from: builder };
}

const products = [
  { product_id: 'PAN-01', description: 'Panneau assemblé', unit: 'UN', cost_price: 0, selling_price: 2500, stock_qty: 0, is_kit: true },
  { product_id: 'BOITIER-A', description: 'Boîtier 24x24', unit: 'UN', cost_price: 100, selling_price: 150, stock_qty: 3, product_group: 'G1' },
  { product_id: 'DISJ-20A', description: 'Disjoncteur 20 A', unit: 'UN', cost_price: 12.5, selling_price: 20, stock_qty: 10, product_group: 'G2' },
  { product_id: 'FIL-14', description: 'Fil 14', unit: 'm', cost_price: 1.2, selling_price: 2, stock_qty: 500 },
  { product_id: 'OLD-KIT', description: 'Kit décoché', unit: 'UN', cost_price: 0, selling_price: 0, stock_qty: 0, is_kit: false },
];
const components = [
  { id: 'c1', kit_code: 'PAN-01', component_code: 'BOITIER-A', quantity: 1, sort_order: 0, notes: null },
  { id: 'c2', kit_code: 'PAN-01', component_code: 'DISJ-20A', quantity: 4, sort_order: 1, notes: 'rangée du haut' },
  { id: 'c3', kit_code: 'OLD-KIT', component_code: 'DISJ-20A', quantity: 1, sort_order: 0, notes: null },
];
const db = fakeDb({ products, product_kit_components: components });

describe('loadKits', () => {
  it('ne reconnaît que les fiches is_kit = true qui ont des composantes, enrichies de leur fiche', async () => {
    const kits = await loadKits(db, ['PAN-01', 'OLD-KIT', 'FIL-14', null, '']);
    expect(Object.keys(kits)).toEqual(['PAN-01']);
    const disj = kits['PAN-01'].components.find((c) => c.component_code === 'DISJ-20A');
    expect(disj.cost_price).toBe(12.5);
    expect(disj.stock_qty).toBe(10);
    expect(disj.product_group).toBe('G2');
    expect(disj.exists).toBe(true);
  });
  it('sans code: aucun appel, objet vide', async () => {
    expect(await loadKits(db, [])).toEqual({});
  });
  it('migration absente (table manquante): aucun kit, comportement d\'avant', async () => {
    const dbNoTable = fakeDb({ products }, { missingTables: ['product_kit_components'] });
    expect(await loadKits(dbNoTable, ['PAN-01'])).toEqual({});
    expect(isMissingSchema({ code: '42703', message: 'column products.is_kit does not exist' })).toBe(true);
    expect(isMissingSchema({ code: '23505', message: 'duplicate key' })).toBe(false);
  });
});

describe('expandMaterialsWithKits (sortie de stock BT/BL)', () => {
  it('remplace la ligne du kit par ses composantes, garde les autres lignes', async () => {
    const materials = [
      { product_id: 'FIL-14', quantity: 25, unit_price: 2 },
      { product_id: null, product_code: 'PAN-01', quantity: 2, unit_price: 2500 },
    ];
    const { lines, expanded } = await expandMaterialsWithKits(db, materials);
    expect(expanded).toEqual([{ kit_code: 'PAN-01', quantity: 2, components: 2 }]);
    expect(lines.map((l) => [l.product_id, l.quantity])).toEqual([['FIL-14', 25], ['BOITIER-A', 2], ['DISJ-20A', 8]]);
    expect(lines[2].unit_price).toBe(12.5);
    expect(lines[2].kit_note).toBe(' · kit PAN-01 ×2');
  });
  it('sans kit dans le document: la liste d\'origine est renvoyée telle quelle', async () => {
    const materials = [{ product_id: 'FIL-14', quantity: 1 }];
    const { lines, expanded } = await expandMaterialsWithKits(db, materials);
    expect(lines).toBe(materials);
    expect(expanded).toEqual([]);
  });
});

describe('expandQuantityMapWithKits (facture / Varia / Réservé)', () => {
  it('ramène la facture et le BT à leurs composantes', async () => {
    expect(await expandQuantityMapWithKits(db, { 'PAN-01': 1, 'DISJ-20A': 2 })).toEqual({ 'BOITIER-A': 1, 'DISJ-20A': 6 });
    const plain = { 'FIL-14': 3 };
    expect(await expandQuantityMapWithKits(db, plain)).toBe(plain);
  });
});

describe('kitSummary (onglet Composantes)', () => {
  it('coûtant total, assemblable et composante limitante', async () => {
    const s = await kitSummary(db, 'PAN-01');
    expect(s.is_kit).toBe(true);
    expect(s.components).toHaveLength(2);
    expect(s.total_cost).toBe(100 + 4 * 12.5);
    expect(s.assemblable).toBe(2);       // BOITIER 3/1 = 3 · DISJ 10/4 = 2
    expect(s.limiting).toBe('DISJ-20A');
    expect(s.components[1].notes).toBe('rangée du haut');
  });
  it('migration absente: fiche vide avec indicateur', async () => {
    const dbNoTable = fakeDb({ products }, { missingTables: ['product_kit_components'] });
    const s = await kitSummary(dbNoTable, 'PAN-01');
    expect(s.components).toEqual([]);
    expect(s.migration_missing).toBe(true);
  });
});
