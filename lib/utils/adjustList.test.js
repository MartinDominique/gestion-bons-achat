/**
 * @file lib/utils/adjustList.test.js
 * @description Tests des règles de la liste « À Ajuster » (quantité comptée → écart → mouvement).
 * @version 1.0.0
 * @date 2026-12-11
 * @changelog
 *   1.0.0 - Version initiale
 */
import { describe, it, expect } from 'vitest';
import {
  parseCountedQuantity,
  computeAdjustment,
  summarizeAdjustments,
  sourceLabel,
  adjustmentNote,
  adjustmentReference,
  formatQty,
} from './adjustList';

describe('parseCountedQuantity', () => {
  it('lit les entiers et les décimales (point ou virgule)', () => {
    expect(parseCountedQuantity('12')).toBe(12);
    expect(parseCountedQuantity('12.5')).toBe(12.5);
    expect(parseCountedQuantity('12,5')).toBe(12.5);
    expect(parseCountedQuantity(' 0 ')).toBe(0);
  });
  it('refuse le vide, le texte et le négatif', () => {
    expect(parseCountedQuantity('')).toBeNaN();
    expect(parseCountedQuantity('abc')).toBeNaN();
    expect(parseCountedQuantity('-3')).toBeNaN();
    expect(parseCountedQuantity(null)).toBeNaN();
  });
});

describe('computeAdjustment', () => {
  it('calcule un ajout (IN) quand le compté dépasse le stock', () => {
    expect(computeAdjustment(9, 12)).toEqual({ current: 9, target: 12, delta: 3, direction: 'IN' });
  });
  it('calcule un retrait (OUT) quand le compté est sous le stock', () => {
    expect(computeAdjustment(9, 7)).toEqual({ current: 9, target: 7, delta: -2, direction: 'OUT' });
  });
  it('aucun changement si le compté égale le stock', () => {
    expect(computeAdjustment(9, 9).direction).toBeNull();
    expect(computeAdjustment(9, 9).delta).toBe(0);
  });
  it('un compté illisible (NaN) laisse le stock tel quel', () => {
    expect(computeAdjustment(9, NaN)).toEqual({ current: 9, target: 9, delta: 0, direction: null });
  });
  it('la cible ne descend jamais sous 0, le stock actuel peut être texte', () => {
    expect(computeAdjustment('4', -2)).toEqual({ current: 4, target: 0, delta: -4, direction: 'OUT' });
    expect(computeAdjustment(null, 3)).toEqual({ current: 0, target: 3, delta: 3, direction: 'IN' });
  });
  it('gère les décimales sans dérive binaire', () => {
    expect(computeAdjustment(0.1, 0.3).delta).toBe(0.2);
  });
});

describe('summarizeAdjustments', () => {
  it('compte les lignes à ajuster, inchangées, + et −', () => {
    const s = summarizeAdjustments([
      { current: 9, counted: 12 },
      { current: 5, counted: 5 },
      { current: 10, counted: 7.5 },
      { current: 1, counted: NaN },
    ]);
    expect(s).toEqual({ total: 4, changed: 2, unchanged: 2, increases: 1, decreases: 1, totalIn: 3, totalOut: 2.5 });
  });
});

describe('sourceLabel / adjustmentNote', () => {
  it('évite de répéter le préfixe déjà présent dans le numéro', () => {
    expect(sourceLabel('work_order', 'BT-2612-004')).toBe('BT-2612-004');
    expect(sourceLabel('delivery_note', 'BL-2612-001')).toBe('BL-2612-001');
    expect(sourceLabel('submission', 'S-2612-010')).toBe('Soumission S-2612-010');
    expect(sourceLabel('supplier_purchase', 'ACH-2612-003')).toBe('AF ACH-2612-003');
    expect(sourceLabel('inventory', null)).toBe('Inventaire');
    expect(sourceLabel('bidon', '')).toBe('Manuel');
  });
  it('compose la note du mouvement avec la provenance et la note libre', () => {
    expect(adjustmentNote({ current: 9, target: 12, sourceType: 'work_order', sourceNumber: 'BT-2612-004', notes: 'bac vide' }))
      .toBe('Liste À ajuster: compté 12 (était 9) · depuis BT-2612-004 · bac vide');
    expect(adjustmentNote({ current: 2.5, target: 0, sourceType: 'manual' }))
      .toBe('Liste À ajuster: compté 0 (était 2,5)');
  });
});

describe('adjustmentReference / formatQty', () => {
  it('produit AJ-AAMMJJ-nnn', () => {
    expect(adjustmentReference(new Date('2026-12-11T15:00:00Z'), 0.1234)).toBe('AJ-261211-123');
    expect(adjustmentReference(new Date('2026-12-11T15:00:00Z'), 0)).toBe('AJ-261211-000');
  });
  it('formate les quantités à la québécoise', () => {
    expect(formatQty(12)).toBe('12');
    expect(formatQty(2.5)).toBe('2,5');
    expect(formatQty('7')).toBe('7');
  });
});
