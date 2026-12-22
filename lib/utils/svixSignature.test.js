/**
 * @file lib/utils/svixSignature.test.js
 * @description Tests de la vérification de signature des webhooks Resend (Svix).
 * @version 1.0.0
 * @date 2026-12-22
 * @changelog
 *   1.0.0 - Version initiale
 */
import { describe, it, expect } from 'vitest';
import { verifySvixSignature, signPayload } from './svixSignature';

const SECRET = 'whsec_' + Buffer.from('un-secret-de-test-assez-long-123456').toString('base64');
const BODY = JSON.stringify({ type: 'email.bounced', data: { email_id: 'abc' } });
const NOW = 1_766_400_000;

function headersFor(body, ts = NOW, secret = SECRET, id = 'msg_1') {
  return { 'svix-id': id, 'svix-timestamp': String(ts), 'svix-signature': `v1,${signPayload(secret, id, String(ts), body)}` };
}

describe('verifySvixSignature', () => {
  it('accepte une signature valide', () => {
    expect(verifySvixSignature({ secret: SECRET, rawBody: BODY, headers: headersFor(BODY), nowSeconds: NOW }).ok).toBe(true);
  });
  it('accepte plusieurs signatures (rotation de secret) si l\'une est bonne', () => {
    const h = headersFor(BODY);
    h['svix-signature'] = `v1,AAAA ${h['svix-signature']}`;
    expect(verifySvixSignature({ secret: SECRET, rawBody: BODY, headers: h, nowSeconds: NOW }).ok).toBe(true);
  });
  it('refuse un corps modifié', () => {
    const r = verifySvixSignature({ secret: SECRET, rawBody: BODY + ' ', headers: headersFor(BODY), nowSeconds: NOW });
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/signature/);
  });
  it('refuse un mauvais secret', () => {
    const r = verifySvixSignature({ secret: 'whsec_' + Buffer.from('autre').toString('base64'), rawBody: BODY, headers: headersFor(BODY), nowSeconds: NOW });
    expect(r.ok).toBe(false);
  });
  it('refuse un horodatage trop vieux (rejeu) ou futur', () => {
    expect(verifySvixSignature({ secret: SECRET, rawBody: BODY, headers: headersFor(BODY, NOW - 600), nowSeconds: NOW }).ok).toBe(false);
    expect(verifySvixSignature({ secret: SECRET, rawBody: BODY, headers: headersFor(BODY, NOW + 600), nowSeconds: NOW }).ok).toBe(false);
  });
  it('refuse sans secret ou sans en-têtes', () => {
    expect(verifySvixSignature({ secret: '', rawBody: BODY, headers: headersFor(BODY), nowSeconds: NOW }).reason).toMatch(/secret/);
    expect(verifySvixSignature({ secret: SECRET, rawBody: BODY, headers: {}, nowSeconds: NOW }).reason).toMatch(/en-têtes/);
  });
});
