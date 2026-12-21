/**
 * @file lib/utils/agingBuckets.test.js
 * @description Tests des tranches d'âge du rapport « Âge des comptes clients ».
 * @version 1.0.0
 * @date 2026-12-21
 * @changelog
 *   1.0.0 - Version initiale
 */
import { describe, it, expect } from 'vitest';
import {
  normalizeBasis,
  bucketDefs,
  agingDays,
  bucketForDays,
  classify,
  sumBuckets,
  bucketPercents,
} from './agingBuckets';

describe('normalizeBasis / bucketDefs', () => {
  it('retombe sur la base « date de facture »', () => {
    expect(normalizeBasis(undefined)).toBe('invoice');
    expect(normalizeBasis('autre')).toBe('invoice');
    expect(normalizeBasis('due')).toBe('due');
  });
  it('4 tranches Acomba par date de facture, 5 tranches par échéance', () => {
    expect(bucketDefs('invoice').map(b => b.key)).toEqual(['b0', 'b30', 'b60', 'b90']);
    expect(bucketDefs('due').map(b => b.key)).toEqual(['current', 'd1_30', 'd31_60', 'd61_90', 'd90_plus']);
  });
});

describe('agingDays', () => {
  it('base facture: jours depuis la date de facture, jamais négatif', () => {
    expect(agingDays({ invoice_date: '2026-07-29' }, '2026-08-31', 'invoice')).toBe(33);
    expect(agingDays({ invoice_date: '2026-08-31' }, '2026-08-31', 'invoice')).toBe(0);
    expect(agingDays({ invoice_date: '2026-09-02' }, '2026-08-31', 'invoice')).toBe(0);
  });
  it('base échéance: jours de retard seulement', () => {
    expect(agingDays({ due_date: '2026-08-28' }, '2026-08-31', 'due')).toBe(3);
    expect(agingDays({ due_date: '2026-09-15' }, '2026-08-31', 'due')).toBe(0);
    expect(agingDays({ due_date: null }, '2026-08-31', 'due')).toBe(0);
  });
});

describe('bucketForDays', () => {
  it('base facture (Acomba): 0-30 Courant, 31-60, 61-90, 91+', () => {
    expect(bucketForDays(0, 'invoice')).toBe('b0');
    expect(bucketForDays(30, 'invoice')).toBe('b0');
    expect(bucketForDays(31, 'invoice')).toBe('b30');
    expect(bucketForDays(60, 'invoice')).toBe('b30');
    expect(bucketForDays(61, 'invoice')).toBe('b60');
    expect(bucketForDays(90, 'invoice')).toBe('b60');
    expect(bucketForDays(91, 'invoice')).toBe('b90');
    expect(bucketForDays(400, 'invoice')).toBe('b90');
  });
  it('base échéance (état de compte): 0 = courant, puis 1-30, 31-60, 61-90, 90+', () => {
    expect(bucketForDays(0, 'due')).toBe('current');
    expect(bucketForDays(1, 'due')).toBe('d1_30');
    expect(bucketForDays(30, 'due')).toBe('d1_30');
    expect(bucketForDays(31, 'due')).toBe('d31_60');
    expect(bucketForDays(90, 'due')).toBe('d61_90');
    expect(bucketForDays(91, 'due')).toBe('d90_plus');
  });
});

describe('classify', () => {
  const inv = { invoice_date: '2026-07-29', due_date: '2026-08-28', balance: 2560.78 };
  it('facture 23042 au 31 août: 33 jours → « 30 jours » (Acomba) / 3 j de retard → 1-30 (relevé)', () => {
    expect(classify(inv, '2026-08-31', 'invoice')).toEqual({ days: 33, bucket: 'b30' });
    expect(classify(inv, '2026-08-31', 'due')).toEqual({ days: 3, bucket: 'd1_30' });
  });
  it('un crédit est classé par son âge en base facture, au courant en base échéance', () => {
    const credit = { invoice_date: '2026-05-01', due_date: '2026-05-31', balance: -100 };
    expect(classify(credit, '2026-08-31', 'invoice').bucket).toBe('b90');
    expect(classify(credit, '2026-08-31', 'due')).toEqual({ days: 0, bucket: 'current' });
  });
});

describe('sumBuckets / bucketPercents', () => {
  it('additionne par tranche, garde les crédits négatifs et calcule les % comme Acomba', () => {
    const lines = [
      { balance: 9230.90, bucket: 'b0' },
      { balance: 4941.57, bucket: 'b30' },
      { balance: -778.01, bucket: 'b60' },
      { balance: 3127.28, bucket: 'b90' },
    ];
    const s = sumBuckets(lines, 'invoice');
    expect(s.balance).toBe(16521.74);
    expect(s.count).toBe(4);
    expect(s.buckets).toEqual({ b0: 9230.90, b30: 4941.57, b60: -778.01, b90: 3127.28 });
    const p = bucketPercents(s.buckets, s.balance);
    expect(p.b0).toBe(55.87);
    expect(p.b30).toBe(29.91);
    expect(p.b60).toBe(-4.71);
    expect(p.b90).toBe(18.93);
  });
  it('total nul: 0 % partout, tranches vides à 0', () => {
    const s = sumBuckets([], 'due');
    expect(s.buckets).toEqual({ current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90_plus: 0 });
    expect(bucketPercents(s.buckets, 0)).toEqual({ current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90_plus: 0 });
  });
});
