/**
 * @file lib/services/aging-report.test.js
 * @description Tests du rapport « Âge des comptes clients » sur une base simulée.
 *              - Même solde que l'état de compte (paiements à la date, crédits, escompte)
 *              - Regroupement par client payeur (billing_parent_id) + nom du relevé
 *              - Tranches par date de facture (Acomba) et par échéance (relevé)
 * @version 1.0.0
 * @date 2026-12-21
 * @changelog
 *   1.0.0 - Version initiale
 */
import { describe, it, expect } from 'vitest';
import { buildAgingReport } from './aging-report';
import { buildStatement } from './statement-data';

const DB = {
  clients: [
    { id: 1, name: 'Tapis Venture U1', company: 'Tapis Venture Inc.', address: '1 rue A', billing_parent_id: null, statement_name: 'Tapis Venture' },
    { id: 2, name: 'Tapis Venture U2', company: null, address: '2 rue B', billing_parent_id: 1, statement_name: null },
    { id: 3, name: 'Le Château Pont-Rouge', company: 'Château PR inc.', address: '3 rue C', billing_parent_id: null, statement_name: null },
    { id: 4, name: 'Client à jour', company: null, address: '', billing_parent_id: null, statement_name: null },
  ],
  settings: [{ id: 1, late_interest_annual_rate: 0, default_payment_terms: null }],
  invoices: [
    // U1: payée en partie (escompte compris) → solde 50
    { id: 10, client_id: 1, client_name: 'U1', invoice_number: '23001', source_number: 'BT-1', source_type: 'work_order', invoice_date: '2026-07-10', due_date: '2026-08-09', total: 150, amount_paid: 100, status: 'partial' },
    // U2: ouverte, 33 jours au 31 août, 3 j de retard
    { id: 11, client_id: 2, client_name: 'U2', invoice_number: '23042', source_number: 'BL-2', source_type: 'delivery_note', invoice_date: '2026-07-29', due_date: '2026-08-28', total: 2560.78, amount_paid: 0, status: 'sent' },
    // U2: crédit ouvert de 100 j
    { id: 12, client_id: 2, client_name: 'U2', invoice_number: '23010', source_number: null, source_type: 'delivery_note', invoice_date: '2026-05-23', due_date: '2026-06-22', total: -40, amount_paid: 0, status: 'sent' },
    // Château: payée APRÈS la date du rapport → ouverte au 31 août, réglée aujourd'hui
    { id: 13, client_id: 3, client_name: 'Château', invoice_number: '23050', source_number: 'BT-3', source_type: 'work_order', invoice_date: '2026-08-20', due_date: '2026-09-19', total: 1000, amount_paid: 1000, status: 'paid' },
    // Château: facture émise après la date du rapport → absente au 31 août
    { id: 14, client_id: 3, client_name: 'Château', invoice_number: '23060', source_number: null, source_type: 'work_order', invoice_date: '2026-09-02', due_date: '2026-10-02', total: 500, amount_paid: 0, status: 'sent' },
    // Brouillon: jamais compté
    { id: 15, client_id: 4, client_name: 'À jour', invoice_number: null, source_number: null, source_type: 'work_order', invoice_date: '2026-08-01', due_date: '2026-08-31', total: 999, amount_paid: 0, status: 'draft' },
    // Client à jour: payée avant la date → solde 0, client absent
    { id: 16, client_id: 4, client_name: 'À jour', invoice_number: '23020', source_number: null, source_type: 'work_order', invoice_date: '2026-06-01', due_date: '2026-07-01', total: 80, amount_paid: 80, status: 'paid' },
  ],
  invoice_payments: [
    { id: 1, invoice_id: 10, client_id: 1, payment_date: '2026-07-18', amount: 98, discount_applied: 2 },
    { id: 2, invoice_id: 13, client_id: 3, payment_date: '2026-10-15', amount: 1000, discount_applied: 0 },
    { id: 3, invoice_id: 16, client_id: 4, payment_date: '2026-06-20', amount: 80, discount_applied: 0 },
  ],
};

function query(table) {
  let rows = [...(DB[table] || [])];
  const q = {
    select() { return q; },
    in(col, vals) { rows = rows.filter(r => vals.map(String).includes(String(r[col]))); return q; },
    eq(col, val) { rows = rows.filter(r => String(r[col]) === String(val)); return q; },
    lte(col, val) { rows = rows.filter(r => String(r[col]) <= String(val)); return q; },
    order(col, { ascending = true } = {}) {
      rows.sort((a, b) => (a[col] > b[col] ? 1 : a[col] < b[col] ? -1 : 0) * (ascending ? 1 : -1));
      return q;
    },
    range(from, to) { return Promise.resolve({ data: rows.slice(from, to + 1), error: null }); },
    single() { return Promise.resolve({ data: rows[0] || null, error: rows[0] ? null : { message: 'absent' } }); },
    maybeSingle() { return Promise.resolve({ data: rows[0] || null, error: null }); },
    then(resolve, reject) { return Promise.resolve({ data: rows, error: null }).then(resolve, reject); },
  };
  return q;
}
const supabase = { from: query };

describe('buildAgingReport — base « date de facture » (Acomba)', () => {
  it('regroupe U1 + U2 sous le nom du relevé, garde le crédit, exclut brouillons / payées / factures futures', async () => {
    const r = await buildAgingReport(supabase, { asOf: '2026-08-31', basis: 'invoice' });

    expect(r.as_of).toBe('2026-08-31');
    expect(r.buckets.map(b => b.key)).toEqual(['b0', 'b30', 'b60', 'b90']);
    expect(r.clients.map(c => c.name)).toEqual(['Tapis Venture', 'Le Château Pont-Rouge']);

    const tv = r.clients[0];
    expect(tv.id).toBe(1);
    expect(tv.members).toEqual(['Tapis Venture U1', 'Tapis Venture U2']);
    expect(tv.invoice_count).toBe(3);
    expect(tv.credit_count).toBe(1);
    expect(tv.balance).toBe(2570.78); // 50 + 2560.78 − 40
    expect(tv.buckets).toEqual({ b0: 0, b30: 2610.78, b60: 0, b90: -40 }); // 23001 (52 j) et 23042 (33 j) → 30 jours

    const inv23042 = tv.invoices.find(i => i.invoice_number === '23042');
    expect(inv23042.days).toBe(33);
    expect(inv23042.bucket).toBe('b30');
    expect(inv23042.client_label).toBe('Tapis Venture U2');
    const inv23001 = tv.invoices.find(i => i.invoice_number === '23001');
    expect(inv23001.paid).toBe(100); // 98 + 2 d'escompte
    expect(inv23001.balance).toBe(50);

    const ch = r.clients[1];
    expect(ch.invoice_count).toBe(1);
    expect(ch.invoices[0].invoice_number).toBe('23050'); // payée le 15 oct., donc ouverte au 31 août
    expect(ch.buckets.b0).toBe(1000);
    expect(ch.members).toEqual([]);
    expect(ch.company).toBe('Château PR inc.');

    expect(r.totals.balance).toBe(3570.78);
    expect(r.totals.client_count).toBe(2);
    expect(r.totals.invoice_count).toBe(4);
    expect(r.totals.percents.b30).toBe(73.12);
  });

  it('à une date plus récente, la facture payée disparaît et la facture de septembre apparaît', async () => {
    const r = await buildAgingReport(supabase, { asOf: '2026-12-01' });
    const ch = r.clients.find(c => c.id === 3);
    expect(ch.invoices.map(i => i.invoice_number)).toEqual(['23060']);
    expect(ch.invoices[0].days).toBe(90);
    expect(ch.invoices[0].bucket).toBe('b60');
  });
});

describe('buildAgingReport — base « échéance » (comme l\'état de compte)', () => {
  it('mêmes soldes que buildStatement() et mêmes tranches de retard', async () => {
    const r = await buildAgingReport(supabase, { asOf: '2026-08-31', basis: 'due' });
    const tv = r.clients.find(c => c.id === 1);
    expect(r.buckets.map(b => b.key)).toEqual(['current', 'd1_30', 'd31_60', 'd61_90', 'd90_plus']);
    // 23042: 3 j de retard; 23001: 22 j; crédit: courant
    expect(tv.buckets).toEqual({ current: -40, d1_30: 2610.78, d31_60: 0, d61_90: 0, d90_plus: 0 });

    const st = await buildStatement(supabase, 2, { asOf: '2026-08-31' });
    expect(st.totals.balance).toBe(tv.balance);
    expect(st.aging).toEqual(tv.buckets);
    expect(st.invoices.map(i => [i.invoice_number, i.balance]).sort())
      .toEqual(tv.invoices.map(i => [i.invoice_number, i.balance]).sort());
  });
});
