/**
 * @file app/api/webhooks/resend/route.test.js
 * @description Tests du webhook Resend (base simulée): signature exigée, rejet tardif après
 *              delivered, delivered reçu après bounced ignoré, raison du bounce conservée,
 *              alerte bureau une seule fois, identifiant inconnu accepté (200), migration absente.
 * @version 1.0.0
 * @date 2026-12-22
 * @changelog
 *   1.0.0 - Version initiale
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { signPayload } from '../../../../lib/utils/svixSignature';

const SECRET = 'whsec_' + Buffer.from('secret-de-test-webhook-resend').toString('base64');

// ---- Base simulée: table email_sends ----
const db = { email_sends: [] };
let missingTable = false;
function query(table) {
  let rows = [...(db[table] || [])];
  let pendingUpdate = null;
  const q = {
    select() { return q; },
    eq(col, val) { rows = rows.filter(r => String(r[col]) === String(val)); return q; },
    in(col, vals) { rows = rows.filter(r => vals.map(String).includes(String(r[col]))); return q; },
    order() { return q; },
    limit() { return q; },
    update(patch) { pendingUpdate = patch; return q; },
    maybeSingle() {
      if (missingTable) return Promise.resolve({ data: null, error: { code: '42P01', message: 'relation "public.email_sends" does not exist' } });
      return Promise.resolve({ data: rows[0] || null, error: null });
    },
    single() {
      if (pendingUpdate) {
        const target = db[table].find(r => rows.includes(r));
        Object.assign(target, pendingUpdate);
        return Promise.resolve({ data: { ...target }, error: null });
      }
      return Promise.resolve({ data: rows[0] || null, error: null });
    },
  };
  return q;
}
vi.mock('../../../../lib/supabaseAdmin', () => ({ supabaseAdmin: { from: (t) => query(t) } }));

const sent = vi.fn(async () => ({ data: { id: 'alert-1' }, error: null }));
vi.mock('resend', () => ({ Resend: class { constructor() { this.emails = { send: sent, get: vi.fn() }; } } }));

const { POST } = await import('./route');

function makeRequest(payload, { secret = SECRET, ts = Math.floor(Date.now() / 1000), tamper = false } = {}) {
  const body = JSON.stringify(payload);
  const id = 'msg_' + Math.random().toString(36).slice(2);
  const sig = signPayload(secret, id, String(ts), body);
  const headers = new Map([
    ['svix-id', id], ['svix-timestamp', String(ts)], ['svix-signature', `v1,${sig}`],
  ]);
  return {
    text: async () => (tamper ? body + ' ' : body),
    headers: { get: (k) => headers.get(k) ?? null },
  };
}

function bounced(emailId, message, created_at = '2026-12-22T15:00:30Z') {
  return { type: 'email.bounced', created_at, data: { email_id: emailId, bounce: { message, type: 'Permanent', subType: 'General' } } };
}
function delivered(emailId, created_at = '2026-12-22T15:00:05Z') {
  return { type: 'email.delivered', created_at, data: { email_id: emailId } };
}

beforeEach(() => {
  process.env.RESEND_WEBHOOK_SECRET = SECRET;
  process.env.RESEND_API_KEY = 're_test';
  process.env.COMPANY_EMAIL = 'bureau@test.local';
  process.env.RESEND_FROM_EMAIL = 'noreply@test.local';
  missingTable = false;
  sent.mockClear();
  db.email_sends = [
    { id: 1, resend_id: 'em_1', document_type: 'invoice', document_id: 42, document_number: '23073', client_id: 7, client_name: 'Client Test', recipients: ['a@client.com'], cc: [], status: 'sent', status_detail: null, events: [], sent_at: '2026-12-22T15:00:00Z' },
  ];
});

describe('webhook Resend', () => {
  it('503 sans secret configuré', async () => {
    delete process.env.RESEND_WEBHOOK_SECRET;
    const res = await POST(makeRequest(delivered('em_1')));
    expect(res.status).toBe(503);
  });

  it('401 si la signature ne correspond pas au corps', async () => {
    const res = await POST(makeRequest(delivered('em_1'), { tamper: true }));
    expect(res.status).toBe(401);
    expect(db.email_sends[0].status).toBe('sent');
  });

  it('delivered puis bounced (rejet tardif) → bounced avec la raison + alerte bureau', async () => {
    let res = await POST(makeRequest(delivered('em_1')));
    expect((await res.json()).status).toBe('delivered');
    expect(db.email_sends[0].status).toBe('delivered');

    const reason = '550 5.7.1 TRANSPORT.RULES.RejectMessage; the message was rejected by organization policy';
    res = await POST(makeRequest(bounced('em_1', reason)));
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.status).toBe('bounced');
    expect(db.email_sends[0].status).toBe('bounced');
    expect(db.email_sends[0].status_detail).toContain('TRANSPORT.RULES.RejectMessage');
    expect(db.email_sends[0].events.map(e => e.type)).toEqual(['email.delivered', 'email.bounced']);
    expect(sent).toHaveBeenCalledTimes(1);
    expect(sent.mock.calls[0][0].to).toEqual(['bureau@test.local']);
    expect(sent.mock.calls[0][0].subject).toContain('Facture 23073');
  });

  it('un delivered reçu APRÈS le bounced n\'écrase pas le rejet (désordre) et n\'alerte pas deux fois', async () => {
    await POST(makeRequest(bounced('em_1', 'Mailbox does not exist')));
    expect(db.email_sends[0].status).toBe('bounced');
    expect(sent).toHaveBeenCalledTimes(1);

    const res = await POST(makeRequest(delivered('em_1')));
    const json = await res.json();
    expect(json.changed).toBe(false);
    expect(db.email_sends[0].status).toBe('bounced');
    expect(db.email_sends[0].status_detail).toBe('Mailbox does not exist (Permanent / General)');
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('le même événement rejoué par Resend n\'est pas ajouté deux fois', async () => {
    await POST(makeRequest(delivered('em_1')));
    await POST(makeRequest(delivered('em_1')));
    expect(db.email_sends[0].events).toHaveLength(1);
  });

  it('identifiant inconnu (courriel interne) → 200 sans erreur', async () => {
    const res = await POST(makeRequest(bounced('em_inconnu', 'x')));
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.found).toBe(false);
    expect(sent).not.toHaveBeenCalled();
  });

  it('événement hors suivi (contact.created) → 200 ignoré', async () => {
    const res = await POST(makeRequest({ type: 'contact.created', data: { id: 'c1' } }));
    expect((await res.json()).ignored).toBe(true);
  });

  it('table absente (migration non passée) → 200 ignoré, pas de boucle de réessais', async () => {
    missingTable = true;
    const res = await POST(makeRequest(delivered('em_1')));
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.ignored).toBe(true);
  });
});
