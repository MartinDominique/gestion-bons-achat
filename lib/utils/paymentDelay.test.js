/**
 * @file lib/utils/paymentDelay.test.js
 * @description Tests du retard à une date donnée (relevé ou paiement) et de l'intérêt simple.
 * @version 1.0.0
 * @date 2026-12-03
 * @changelog
 *   1.0.0 - Version initiale
 */
import { describe, it, expect } from 'vitest';
import { daysBetween, daysLate, interestForDays, paymentDelay, delayLabel } from './paymentDelay';

describe('retard à une date donnée', () => {
  // Cas réel (Fabrication SBL, facture 23103): facturée le 22 oct. 2026, Net 30 → échéance 21 nov.
  const due = '2026-11-21';

  it('jours entre deux dates, sans fuseau horaire', () => {
    expect(daysBetween('2026-11-21', '2026-12-03')).toBe(12);
    expect(daysBetween('2026-11-21', '2026-11-25')).toBe(4);
    expect(daysBetween('2026-11-21', '2026-11-21')).toBe(0);
    expect(daysBetween('2026-11-21', '2026-11-10')).toBe(-11);
    // Changement d'heure (1er nov. 2026) et passage d'année: toujours des jours entiers
    expect(daysBetween('2026-10-30', '2026-11-03')).toBe(4);
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
    expect(daysBetween('n/a', '2026-11-21')).toBeNull();
    expect(daysBetween(null, '2026-11-21')).toBeNull();
  });

  it('retard au relevé vs retard au paiement (même facture)', () => {
    expect(daysLate(due, '2026-12-03')).toBe(12);   // relevé au 3 déc.
    expect(daysLate(due, '2026-11-25')).toBe(4);    // paiement reçu le 25 nov.
    expect(daysLate(due, '2026-11-20')).toBe(0);    // reçu avant l'échéance
    expect(daysLate(null, '2026-11-25')).toBe(0);
  });

  it('intérêt simple = solde × taux × jours / 365', () => {
    expect(interestForDays(223.49, 12, 24)).toBe(1.76);
    expect(interestForDays(223.49, 4, 24)).toBe(0.59);
    expect(interestForDays(223.49, 0, 24)).toBe(0);
    expect(interestForDays(223.49, 4, 0)).toBe(0);
    expect(interestForDays(-114.61, 30, 24)).toBe(0); // crédit: jamais d'intérêt
  });

  it('situation d\'un paiement et libellé d\'historique', () => {
    expect(paymentDelay(due, '2026-11-25')).toEqual({ days: 4, late: 4, early: 0, status: 'late' });
    expect(paymentDelay(due, '2026-11-21')).toEqual({ days: 0, late: 0, early: 0, status: 'on_time' });
    expect(paymentDelay(due, '2026-11-16')).toEqual({ days: -5, late: 0, early: 5, status: 'early' });
    expect(paymentDelay(null, '2026-11-16').status).toBe('unknown');
    expect(delayLabel(due, '2026-11-25')).toBe('reçu 4 j après l\'échéance');
    expect(delayLabel(due, '2026-11-16')).toBe('reçu 5 j avant l\'échéance');
    expect(delayLabel(due, '2026-11-21')).toBe('reçu le jour de l\'échéance');
    expect(delayLabel(null, '2026-11-21')).toBe('');
  });
});
