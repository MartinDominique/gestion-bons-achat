/**
 * @file app/api/webhooks/resend/route.js
 * @description Webhook Resend: suivi de livraison des courriels clients.
 *              - Route PUBLIQUE (lib/auth/publicApiRoutes.js) protégée par la SIGNATURE Svix
 *                (en-têtes svix-id / svix-timestamp / svix-signature, secret RESEND_WEBHOOK_SECRET).
 *                Sans secret configuré: 503 et rien n'est traité. Signature invalide: 401.
 *              - Événements traités: email.sent, email.delivered, email.delivery_delayed,
 *                email.bounced, email.complained, email.failed → statut de la ligne `email_sends`
 *                retrouvée par `data.email_id`, avec la règle « une erreur n'est jamais écrasée
 *                par un delivered » (lib/utils/emailStatus.js). Raison du rejet
 *                (data.bounce.message) conservée dans status_detail.
 *              - Alerte au bureau (COMPANY_EMAIL) quand un envoi passe NOUVELLEMENT en
 *                bounced / complained / failed (une seule fois par envoi).
 *              - Réponse 200 même si l'identifiant est inconnu (courriel interne, rapport…):
 *                Resend ne doit pas réessayer indéfiniment. Erreur base → 500 (Resend réessaie).
 *              Configuration: Resend → Webhooks → Add endpoint → https://<app>/api/webhooks/resend,
 *              cocher les 6 événements ci-dessus, copier le « Signing secret » (whsec_…) dans
 *              Vercel → RESEND_WEBHOOK_SECRET (Sensitive). Voir Paramètres → Infos.
 * @version 1.0.0
 * @date 2026-12-22
 * @changelog
 *   1.0.0 - Version initiale (audit suivi de livraison des courriels)
 */
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../../lib/supabaseAdmin';
import { verifySvixSignature } from '../../../../lib/utils/svixSignature';
import { statusFromResendEvent, detailFromResendPayload } from '../../../../lib/utils/emailStatus';
import { applyEmailEvent, notifyOfficeOfRejection } from '../../../../lib/services/email-log';

import { Resend } from 'resend';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) {
    console.error('[webhook resend] RESEND_WEBHOOK_SECRET manquant: événement ignoré');
    return NextResponse.json({ success: false, error: 'Webhook non configuré (RESEND_WEBHOOK_SECRET)' }, { status: 503 });
  }

  // Corps BRUT: la signature porte sur les octets exacts, pas sur un JSON re-sérialisé
  const rawBody = await request.text();
  const headers = {
    'svix-id': request.headers.get('svix-id'),
    'svix-timestamp': request.headers.get('svix-timestamp'),
    'svix-signature': request.headers.get('svix-signature'),
  };
  const sig = verifySvixSignature({ secret, rawBody, headers });
  if (!sig.ok) {
    console.warn('[webhook resend] signature refusée:', sig.reason);
    return NextResponse.json({ success: false, error: `Signature invalide: ${sig.reason}` }, { status: 401 });
  }

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ success: false, error: 'JSON invalide' }, { status: 400 });
  }

  const type = payload?.type || '';
  const resendId = payload?.data?.email_id || payload?.data?.id || null;
  const status = statusFromResendEvent(type);
  if (!status || !resendId) {
    // Événement hors suivi (contact.*, domain.*) ou sans identifiant: accusé de réception
    return NextResponse.json({ success: true, ignored: true, type });
  }

  const detail = detailFromResendPayload(payload) || null;
  const at = payload?.created_at || payload?.data?.created_at || new Date().toISOString();

  const res = await applyEmailEvent(supabaseAdmin, { resendId, eventType: type, at, detail, source: 'webhook' });
  if (!res.ok) {
    if (res.missingTable) {
      // Migration non passée: inutile que Resend réessaie
      console.error('[webhook resend] table email_sends absente (migration 20261222b):', res.error);
      return NextResponse.json({ success: true, ignored: true, reason: 'email_sends absente' });
    }
    console.error('[webhook resend] mise à jour impossible:', res.error);
    return NextResponse.json({ success: false, error: res.error }, { status: 500 });
  }

  if (res.found && res.newlyRejected) {
    // Alerte bureau (best-effort). Ce courriel d'alerte n'est pas journalisé: son propre
    // événement reviendra ici avec un identifiant inconnu → ignoré (pas de boucle).
    const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;
    await notifyOfficeOfRejection(resend, res.row);
  }

  return NextResponse.json({
    success: true,
    type,
    found: res.found,
    changed: res.changed,
    status: res.status || null,
  });
}
