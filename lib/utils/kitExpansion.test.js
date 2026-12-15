/**
 * @file lib/utils/kitExpansion.test.js
 * @description Tests des produits assemblés (kits): remplacement d'un kit par ses composantes.
 * @version 1.0.0
 * @date 2026-12-15
 * @changelog
 *   1.0.0 - Version initiale
 */
import { describe, it, expect } from 'vitest';
import {
  kitKey,
  indexKits,
  isKitCode,
  expandQuantityMap,
  expandMaterials,
  kitCost,
  kitAssemblable,
} from './kitExpansion';

const rows = [
  { kit_code: 'PAN-01', component_code: 'BOITIER-A', quantity: 1, description: 'Boîtier', unit: 'UN', cost_price: 100, product_group: 'G1', stock_qty: 3 },
  { kit_code: 'PAN-01', component_code: 'DISJ-20A', quantity: 4, description: 'Disjoncteur', unit: 'UN', cost_price: 12.5, product_group: 'G2', stock_qty: 10 },
  { kit_code: 'PAN-01', component_code: 'RAIL-DIN', quantity: 0.5, description: 'Rail', unit: 'm', cost_price: 8, product_group: '', stock_qty: 2 },
  { kit_code: 'PAN-02', component_code: 'DISJ-20A', quantity: 2, description: 'Disjoncteur', unit: 'UN', cost_price: 12.5, stock_qty: 10 },
  // lignes invalides ignorées
  { kit_code: 'BAD', component_code: '', quantity: 1 },
  { kit_code: 'BAD2', component_code: 'X', quantity: 0 },
];
const kits = indexKits(rows, { 'PAN-01': { description: 'Panneau 1' } });

describe('indexKits / isKitCode', () => {
  it('indexe par code (trim + casse ignorée) et ignore les lignes invalides', () => {
    expect(Object.keys(kits).sort()).toEqual(['PAN-01', 'PAN-02']);
    expect(kits['PAN-01'].components).toHaveLength(3);
    expect(kits['PAN-01'].description).toBe('Panneau 1');
    expect(isKitCode(' pan-01 ', kits)).toBe(true);
    expect(isKitCode('DISJ-20A', kits)).toBe(false);
    expect(isKitCode(null, kits)).toBe(false);
    expect(kitKey('  abc ')).toBe('ABC');
  });
});

describe('expandQuantityMap', () => {
  it('remplace le kit par ses composantes (qté kit × qté par kit)', () => {
    expect(expandQuantityMap({ 'PAN-01': 2 }, kits)).toEqual({
      'BOITIER-A': 2,
      'DISJ-20A': 8,
      'RAIL-DIN': 1,
    });
  });
  it('additionne une composante partagée et une composante vendue seule', () => {
    expect(expandQuantityMap({ 'PAN-01': 1, 'PAN-02': 1, 'DISJ-20A': 3 }, kits)).toEqual({
      'BOITIER-A': 1,
      'DISJ-20A': 4 + 2 + 3,
      'RAIL-DIN': 0.5,
    });
  });
  it('laisse les produits ordinaires intacts et ne touche jamais au code du kit', () => {
    const out = expandQuantityMap({ 'FIL-14': 25, 'PAN-01': 1 }, kits);
    expect(out['FIL-14']).toBe(25);
    expect(out['PAN-01']).toBeUndefined();
  });
  it('sans kit: identité', () => {
    expect(expandQuantityMap({ A: 1, B: 2 }, {})).toEqual({ A: 1, B: 2 });
    expect(expandQuantityMap({}, kits)).toEqual({});
  });
});

describe('expandMaterials', () => {
  it('remplace la ligne du kit par des lignes composantes prêtes pour la sortie de stock', () => {
    const { lines, expanded } = expandMaterials(
      [
        { product_id: 'FIL-14', quantity: 25, unit_price: 1.2 },
        { product_id: null, product_code: 'PAN-01', quantity: 2, unit_price: 1500 },
      ],
      kits
    );
    expect(lines).toHaveLength(4);
    expect(lines[0]).toEqual({ product_id: 'FIL-14', quantity: 25, unit_price: 1.2 });
    const disj = lines.find((l) => l.product_id === 'DISJ-20A');
    expect(disj.quantity).toBe(8);
    expect(disj.unit_price).toBe(12.5);          // coûtant de la composante, pas le vendant du kit
    expect(disj.product.product_group).toBe('G2');
    expect(disj.from_kit).toBe(true);
    expect(disj.kit_code).toBe('PAN-01');
    expect(disj.kit_note).toContain('PAN-01');
    expect(lines.find((l) => l.product_id === 'RAIL-DIN').quantity).toBe(1);
    expect(lines.some((l) => l.product_id === 'PAN-01')).toBe(false);
    expect(expanded).toEqual([{ kit_code: 'PAN-01', quantity: 2, components: 3 }]);
  });
  it('un kit en crédit (quantité négative) rend des composantes négatives', () => {
    const { lines } = expandMaterials([{ product_id: 'PAN-02', quantity: -1 }], kits);
    expect(lines).toEqual([expect.objectContaining({ product_id: 'DISJ-20A', quantity: -2 })]);
  });
  it('quantité 0 ou ligne sans code: inchangée', () => {
    const src = [{ product_id: 'PAN-01', quantity: 0 }, { description: 'libre', quantity: 1 }];
    expect(expandMaterials(src, kits).lines).toEqual(src);
    expect(expandMaterials(null, kits).lines).toEqual([]);
  });
});

describe('kitCost / kitAssemblable', () => {
  it('coûtant = somme qté × coûtant, arrondi au cent', () => {
    expect(kitCost(kits['PAN-01'].components)).toBe(100 + 4 * 12.5 + 0.5 * 8);
    expect(kitCost([])).toBe(0);
    expect(kitCost([{ quantity: 3, cost_price: 0.333 }])).toBe(1);
  });
  it('assemblable = min ⌊en main / qté par kit⌋ et nomme la composante limitante', () => {
    // BOITIER 3/1 = 3 · DISJ 10/4 = 2 · RAIL 2/0.5 = 4 → 2, limité par DISJ-20A
    expect(kitAssemblable(kits['PAN-01'].components)).toEqual({ quantity: 2, limiting: 'DISJ-20A' });
    expect(kitAssemblable(kits['PAN-02'].components)).toEqual({ quantity: 5, limiting: 'DISJ-20A' });
    expect(kitAssemblable([{ component_code: 'X', quantity: 1, stock_qty: -4 }])).toEqual({ quantity: 0, limiting: 'X' });
    expect(kitAssemblable([])).toEqual({ quantity: null, limiting: null });
  });
});
