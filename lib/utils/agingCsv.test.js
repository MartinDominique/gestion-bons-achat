/**
 * @file lib/utils/agingCsv.test.js
 * @description Tests de l'export CSV du rapport « Âge des comptes clients ».
 * @version 1.0.0
 * @date 2026-12-21
 * @changelog
 *   1.0.0 - Version initiale
 */
import { describe, it, expect } from 'vitest';
import { summaryCsv, detailCsv, num, cell } from './agingCsv';

const report = {
  as_of: '2026-08-31',
  basis: 'invoice',
  buckets: [
    { key: 'b0', label: 'Courant' },
    { key: 'b30', label: '30 jours' },
    { key: 'b60', label: '60 jours' },
    { key: 'b90', label: '90 jours' },
  ],
  clients: [
    {
      id: 7, name: 'Le Château; Pont-Rouge', invoice_count: 1, balance: 2560.78,
      buckets: { b0: 0, b30: 2560.78, b60: 0, b90: 0 },
      invoices: [{ invoice_number: '23042', source_number: 'BT-2607-012', invoice_date: '2026-07-29', due_date: '2026-08-28', total: 2560.78, paid: 0, balance: 2560.78, days: 33, bucket: 'b30' }],
    },
    {
      id: 9, name: 'Multi-Excel', invoice_count: 2, balance: 100,
      buckets: { b0: 100, b30: 0, b60: 0, b90: 0 },
      invoices: [
        { invoice_number: '23050', invoice_date: '2026-08-20', due_date: '2026-09-19', total: 150, paid: 50, balance: 100, days: 11, bucket: 'b0' },
      ],
    },
  ],
  totals: { invoice_count: 3, balance: 2660.78, buckets: { b0: 100, b30: 2560.78, b60: 0, b90: 0 }, percents: { b0: 3.76, b30: 96.24, b60: 0, b90: 0 } },
};

describe('num / cell', () => {
  it('écrit les montants avec la virgule décimale, sans symbole', () => {
    expect(num(1234.5)).toBe('1234,50');
    expect(num(-778.01)).toBe('-778,01');
    expect(num(null)).toBe('');
  });
  it('protège les cellules qui contiennent ; ou "', () => {
    expect(cell('a;b')).toBe('"a;b"');
    expect(cell('dit "oui"')).toBe('"dit ""oui"""');
    expect(cell('simple')).toBe('simple');
  });
});

describe('summaryCsv', () => {
  it('BOM, en-tête, une ligne par client, TOTAUX et %', () => {
    const csv = summaryCsv(report);
    expect(csv.startsWith('\ufeff')).toBe(true);
    const lines = csv.replace('\ufeff', '').trim().split('\r\n');
    expect(lines[0]).toBe('Âge des comptes clients;au 2026-08-31;Base: Date de facture');
    expect(lines[1]).toBe('Client;Factures;Montant dû;Courant;30 jours;60 jours;90 jours');
    expect(lines[2]).toBe('"Le Château; Pont-Rouge";1;2560,78;0,00;2560,78;0,00;0,00');
    expect(lines[4]).toBe('TOTAUX;3;2660,78;100,00;2560,78;0,00;0,00');
    expect(lines[5]).toBe('%;;100,00;3,76;96,24;0,00;0,00');
  });
});

describe('detailCsv', () => {
  it('une ligne par facture, tranche en toutes lettres', () => {
    const lines = detailCsv(report).replace('\ufeff', '').trim().split('\r\n');
    expect(lines[1]).toBe('Client;Fiche;Numéro;Réf.;Date;Échéance;Montant;Payé;Solde;Jours;Tranche');
    expect(lines[2]).toBe('"Le Château; Pont-Rouge";;23042;BT-2607-012;2026-07-29;2026-08-28;2560,78;0,00;2560,78;33;30 jours');
    expect(lines).toHaveLength(4);
  });
  it('peut se limiter à certains clients', () => {
    const lines = detailCsv(report, { clientIds: [9] }).replace('\ufeff', '').trim().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[2].startsWith('Multi-Excel;;23050')).toBe(true);
  });
});
