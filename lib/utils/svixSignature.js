/**
 * @file lib/utils/svixSignature.js
 * @description Vérification de la signature des webhooks Resend (format Svix), sans dépendance.
 *              En-têtes: `svix-id`, `svix-timestamp`, `svix-signature` (« v1,<base64> » séparés
 *              par des espaces). Signature = HMAC-SHA256(secret, `${id}.${timestamp}.${corps brut}`)
 *              en base64; le secret `whsec_…` est encodé en base64 après le préfixe.
 *              Rejette un horodatage à plus de 5 minutes (rejeu). Comparaison à temps constant.
 *              Pur et testé (npm test). Source: https://resend.com/docs/dashboard/webhooks/verify-webhooks-requests
 * @version 1.0.0
 * @date 2026-12-22
 * @changelog
 *   1.0.0 - Version initiale (audit suivi de livraison des courriels)
 */
import { createHmac, timingSafeEqual } from 'crypto';

export const SVIX_TOLERANCE_SECONDS = 5 * 60;

/** Octets du secret: « whsec_<base64> » → Buffer. Un secret sans préfixe est pris tel quel (base64). */
export function secretBytes(secret) {
  const raw = String(secret || '').trim();
  const b64 = raw.startsWith('whsec_') ? raw.slice('whsec_'.length) : raw;
  return Buffer.from(b64, 'base64');
}

/** Signature attendue (base64) pour un corps brut donné. */
export function signPayload(secret, svixId, svixTimestamp, rawBody) {
  return createHmac('sha256', secretBytes(secret))
    .update(`${svixId}.${svixTimestamp}.${rawBody}`)
    .digest('base64');
}

/**
 * Vérifie une requête webhook.
 * @param {object} args
 * @param {string} args.secret - RESEND_WEBHOOK_SECRET (whsec_…)
 * @param {string} args.rawBody - corps EXACT de la requête (texte, pas re-sérialisé)
 * @param {object} args.headers - { 'svix-id', 'svix-timestamp', 'svix-signature' } (minuscules)
 * @param {number} [args.nowSeconds] - horloge (tests)
 * @returns {{ ok: boolean, reason?: string }}
 */
export function verifySvixSignature({ secret, rawBody, headers, nowSeconds }) {
  if (!secret) return { ok: false, reason: 'secret manquant' };
  const id = headers?.['svix-id'];
  const ts = headers?.['svix-timestamp'];
  const sigHeader = headers?.['svix-signature'];
  if (!id || !ts || !sigHeader) return { ok: false, reason: 'en-têtes svix manquants' };

  const tsNum = Number(ts);
  if (!Number.isFinite(tsNum)) return { ok: false, reason: 'horodatage invalide' };
  const now = Number.isFinite(nowSeconds) ? nowSeconds : Math.floor(Date.now() / 1000);
  if (Math.abs(now - tsNum) > SVIX_TOLERANCE_SECONDS) return { ok: false, reason: 'horodatage hors tolérance (5 min)' };

  let expected;
  try {
    expected = Buffer.from(signPayload(secret, id, ts, rawBody), 'base64');
  } catch {
    return { ok: false, reason: 'secret invalide' };
  }

  const candidates = String(sigHeader)
    .split(/\s+/)
    .map(s => s.trim())
    .filter(Boolean)
    .map(s => (s.includes(',') ? s.split(',') : ['v1', s]))
    .filter(([version]) => version === 'v1')
    .map(([, sig]) => sig);

  for (const sig of candidates) {
    let got;
    try { got = Buffer.from(sig, 'base64'); } catch { continue; }
    if (got.length === expected.length && timingSafeEqual(got, expected)) return { ok: true };
  }
  return { ok: false, reason: 'signature invalide' };
}
