/**
 * @file app/api/statements/[clientId]/history/route.test.js
 * @description Tests de la route d'historique de l'état de compte (base simulée):
 *              regroupement des paiements par saisie, compteur de relevés par facture,
 *              compte payeur commun, tolérance si statement_sends n'existe pas.
 * @version 1.0.0
 * @date 2026-12-19
 * @changelog
 *   1.0.0 - Version initiale
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---- Base simulée (chaînage minimal de supabase-js) ----
const db = {
  clients: [
    { id: 1, name: 'Tapis U1', billing_parent_id: null, statement_name: 'Tapis Venture' },
    { id: 2, name: 'Tapis U2', billing_parent_id: 1, statement_name: null },
    { id: 3, name: 'Autre', billing_parent_id: null, statement_name: null },
  ],
  invoices: [
    { id: 10, client_id: 1, invoice_number: '23100', source_number: 'BT-1', invoice_date: '2026-10-01', due_date: '2026-10-31', total: 100, amount_paid: 100, status: 'paid' },
    { id: 11, client_id: 2, invoice_number: '23101', source_number: 'BL-1', invoice_date: '2026-10-05', due_date: '2026-11-04', total: 200, amount_paid: 200, status: 'paid' },
    { id: 12, client_id: 1, invoice_number: '23102', source_number: null, invoice_date: '2026-11-01', due_date: '2026-12-01', total: 300, amount_paid: 0, status: 'sent' },
    { id: 13, client_id: 1, invoice_number: '23050', source_number: null, invoice_date: '2026-05-01', due_date: '2026-05-31', total: 50, amount_paid: 50, status: 'paid' }, // payée avant le module
    { id: 99, client_id: 3, invoice_number: '23999', source_number: null, invoice_date: '2026-11-01', due_date: '2026-12-01', total: 999, amount_paid: 0, status: 'sent' },
  ],
  invoice_payments: [
    // Une saisie multi-factures: 2 lignes, même date/mode/réf., 10 s d'écart
    { id: 1, invoice_id: 10, client_id: 1, payment_date: '2026-11-20', amount: 100, discount_applied: 0, method: 'cheque', reference: '1042', notes: 'merci', created_at: '2026-11-20T15:00:00Z' },
    { id: 2, invoice_id: 11, client_id: 2, payment_date: '2026-11-20', amount: 200, discount_applied: 0, method: 'cheque', reference: '1042', notes: null, created_at: '2026-11-20T15:00:10Z' },
    // Une autre saisie, même jour, autre chèque
    { id: 3, invoice_id: 12, client_id: 1, payment_date: '2026-11-20', amount: 0, discount_applied: 0, method: 'cheque', reference: '1043', notes: null, created_at: '2026-11-20T16:00:00Z' },
  ],
  statement_sends: [
    { id: 1, client_id: 1, client_name: 'Tapis Venture', statement_date: '2026-11-15', sent_at: '2026-11-15T14:00:00Z', sent_to: ['a@b.com'], cc: 'bureau@x.com', include_interest: true, interest_rate: 24, balance: 300, interest: 1.5, total_due: 301.5, open_count: 1, credit_count: 0, invoices: [{ invoice_id: 12, invoice_number: '23102', balance: 300, days_overdue: 0, interest: 0, is_credit: false }], pdf_path: 'statements/2026/11/x.pdf' },
    { id: 2, client_id: 1, client_name: 'Tapis Venture', statement_date: '2026-12-10', sent_at: '2026-12-10T14:00:00Z', sent_to: ['a@b.com', 'c@d.com'], cc: null, include_interest: false, interest_rate: 24, balance: 300, interest: 1.8, total_due: 300, open_count: 1, credit_count: 0, invoices: [{ invoice_id: 12, invoice_number: '23102', balance: 300, days_overdue: 9, interest: 1.8, is_credit: false }], pdf_path: null },
    { id: 3, client_id: 3, client_name: 'Autre', statement_date: '2026-12-01', sent_at: '2026-12-01T10:00:00Z', sent_to: ['z@z.com'], cc: null, include_interest: true, interest_rate: 24, balance: 999, interest: 0, total_due: 999, open_count: 1, credit_count: 0, invoices: [{ invoice_id: 99, invoice_number: '23999' }], pdf_path: null },
  ],
};
let missingSendsTable = false;

function query(table) {
  let rows = [...(db[table] || [])];
  const q = {
    select() { return q; },
    in(col, vals) { rows = rows.filter(r => vals.map(String).includes(String(r[col]))); return q; },
    eq(col, val) { rows = rows.filter(r => String(r[col]) === String(val)); return q; },
    order(col, { ascending } = {}) {
      rows.sort((a, b) => (String(a[col]) > String(b[col]) ? 1 : -1) * (ascending === false ? -1 : 1));
      return q;
    },
    range(from, to) {
      if (table === 'statement_sends' && missingSendsTable) {
        return Promise.resolve({ data: null, error: { code: '42P01', message: 'relation "public.statement_sends" does not exist' } });
      }
      return Promise.resolve({ data: rows.slice(from, to + 1), error: null });
    },
    maybeSingle() { return Promise.resolve({ data: rows[0] || null, error: null }); },
  };
  return q;
}

const signed = vi.fn(async (path) => ({ data: { signedUrl: `https://signed/${path}` }, error: null }));
vi.mock('../../../../../lib/supabaseAdmin', () => ({
  supabaseAdmin: {
    from: (t) => query(t),
    storage: { from: () => ({ createSignedUrl: signed }) },
  },
}));

const { GET } = await import('./route.js');
const call = (clientId, qs = '') => GET(new Request(`http://x/api/statements/${clientId}/history${qs}`), { params: { clientId: String(clientId) } });

describe('GET /api/statements/[clientId]/history', () => {
  beforeEach(() => { missingSendsTable = false; });

  it('regroupe les paiements d\'une même saisie et couvre les fiches regroupées', async () => {
    const json = await (await call(2)).json(); // fiche rattachée → compte payeur 1
    expect(json.success).toBe(true);
    expect(json.data.head_id).toBe(1);
    expect(json.data.payments).toHaveLength(2);
    const [second, first] = json.data.payments; // tri: date desc puis created desc
    expect(second.reference).toBe('1043');
    expect(first.reference).toBe('1042');
    expect(first.invoice_count).toBe(2);
    expect(first.amount).toBe(300);
    expect(first.notes).toBe('merci');
    expect(first.lines.map(l => l.invoice_number)).toEqual(['23100', '23101']);
    expect(first.lines[1].client_label).toBe('Tapis U2');
    expect(json.data.payment_line_count).toBe(3);
    expect(json.data.legacy_paid_count).toBe(1); // 23050 payée sans ligne
  });

  it('liste les relevés envoyés du client (pas ceux des autres) et compte par facture', async () => {
    const json = await (await call(1)).json();
    expect(json.data.sends_available).toBe(true);
    expect(json.data.sends.map(s => s.id)).toEqual([2, 1]); // plus récent d'abord
    expect(json.data.sends[0].include_interest).toBe(false);
    expect(json.data.sends[0].has_pdf).toBe(false);
    expect(json.data.sends[1].has_pdf).toBe(true);
    expect(json.data.invoice_sends[12]).toEqual({ count: 2, last_sent_at: '2026-12-10T14:00:00Z', last_statement_date: '2026-12-10' });
    expect(json.data.invoice_sends[99]).toBeUndefined();
  });

  it('retourne une URL signée pour le PDF d\'un envoi du client, 404 sinon', async () => {
    const ok = await (await call(1, '?pdf=1')).json();
    expect(ok.success).toBe(true);
    expect(ok.pdf_url).toBe('https://signed/statements/2026/11/x.pdf');
    expect((await call(1, '?pdf=3')).status).toBe(404); // envoi d'un autre client
    expect((await call(1, '?pdf=2')).status).toBe(404); // aucun PDF conservé
  });

  it('reste utilisable si la table statement_sends n\'existe pas', async () => {
    missingSendsTable = true;
    const json = await (await call(1)).json();
    expect(json.success).toBe(true);
    expect(json.data.sends_available).toBe(false);
    expect(json.data.sends).toEqual([]);
    expect(json.data.payments).toHaveLength(2);
  });
});
