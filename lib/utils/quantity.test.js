/**
 * @file lib/utils/quantity.test.js
 * @description Tests de la règle « quantité entière ou décimale » selon l'unité.
 * @version 1.0.0
 * @date 2026-11-29
 * @changelog
 *   1.0.0 - Version initiale
 */
import { describe, it, expect } from 'vitest';
import { allowsDecimals, isQuantityAllowed, quantityError, parseQuantity, quantityStep } from './quantity';

describe('quantité selon l\'unité', () => {
  it('les unités comptées refusent les décimales', () => {
    for (const u of ['UN', 'Un', 'un', '', null, undefined, 'Bte', 'Rl', 'Pqt', 'pcs', 'Unité']) {
      expect(allowsDecimals(u)).toBe(false);
    }
    expect(isQuantityAllowed(2.5, 'UN')).toBe(false);
    expect(isQuantityAllowed(3, 'UN')).toBe(true);
    expect(isQuantityAllowed(-2, 'UN')).toBe(true); // crédit
    expect(quantityError(2.5, 'UN')).toMatch(/quantité entière/);
    expect(quantityError(2, 'UN')).toBeNull();
  });
  it('les unités mesurées acceptent les décimales', () => {
    for (const u of ['M', 'Pi', 'PO', 'IN', 'Kg', 'Lb', 'L', 'H', 'HR', 'Ln', 'LN', 'PI2']) {
      expect(allowsDecimals(u)).toBe(true);
      expect(quantityError(12.5, u)).toBeNull();
    }
  });
  it('lecture et pas du champ', () => {
    expect(parseQuantity('12.5', 'M')).toBe(12.5);
    expect(parseQuantity('12,5', 'M')).toBe(12.5);
    expect(parseQuantity('12.5', 'UN')).toBe(12);
    expect(Number.isNaN(parseQuantity('', 'UN'))).toBe(true);
    expect(quantityStep('M')).toBe('any');
    expect(quantityStep('UN')).toBe('1');
  });
});
