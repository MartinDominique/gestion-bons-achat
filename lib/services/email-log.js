/**
 * @file lib/services/email-log.js
 * @description Journal des courriels clients (table `email_sends`) — côté SERVEUR seulement
 *              (app/api/** et lib/services/**), via un client Supabase service_role.
 *              - recordEmailSend(): UNE ligne par courriel remis à Resend, avec l'identifiant
 *                Resend (clé du webhook). L'erreur d'insert est VÉRIFIÉE et renvoyée à l'appelant
 *                (jamais avalée): la route la remonte à l'écran dans `warning`.
 *              - applyEmailEvent(): met à jour le statut par identifiant Resend selon
 *                lib/utils/emailStatus.js (une erreur n'est jamais écrasée par un « delivered »),
 *                conserve la raison du rejet et l'historique des événements.
 *              - checkWithResend(): vérification ACTIVE via GET /emails/{id} (même règle), pour
 *                le suivi à l'écran après un envoi, même si le webhook n'est pas configuré.
 *              - notifyOfficeOfRejection(): alerte au bureau (COMPANY_EMAIL) sur un rejet.
 *              - Lectures: dernier envoi par document, envois par identifiant, envois d'un client.
 *              Tolérant: si la migration 20261222b n'est pas passée, tout renvoie « table absente »
 *              sans jamais faire échouer l'envoi (le courriel est déjà parti).
 * @version 1.0.0
 * @date 2026-12-22
 * @changelog
 *   1.0.0 - Version initiale (audit suivi de livraison des courriels)
 */
import {
  EMAIL_STATUS, nextEmailStatus, statusFromResendEvent, detailFromResendPayload,
  isErrorStatus, emailStatusSentence,
} from '../utils/emailStatus';

export const EMAIL_SENDS_TABLE = 'email_sends';
export const SEND_COLUMNS =
  'id, resend_id, document_type, document_id, document_number, client_id, client_name, recipients, cc, subject, status, status_detail, last_event_at, events, sent_at, created_at, updated_at';

/** Table absente (migration 20261222b non passée)? */
export function isMissingTableError(error) {
  if (!error) return false;
  const msg = String(error.message || '');
  return error.code === '42P01' || (/email_sends/.test(msg) && /does not exist|not find|schema cache/i.test(msg));
}

function toList(v) {
  if (!v) return [];
  if (Array.isArray(v)) return v.filter(Boolean).map(String);
  return String(v).split(',').map(s => s.trim()).filter(Boolean);
}

/**
 * Enregistre un courriel remis à Resend.
 * @param {object} supabase - client service_role
 * @param {object} p
 * @param {'work_order'|'delivery_note'|'invoice'|'statement'|'bcc'|'other'} p.documentType
 * @param {number|string|null} [p.documentId]
 * @param {string} [p.documentNumber]
 * @param {number|string|null} [p.clientId]
 * @param {string} [p.clientName]
 * @param {string[]|string} p.recipients
 * @param {string[]|string} [p.cc]
 * @param {string} [p.subject]
 * @param {string|null} p.resendId - data.id renvoyé par resend.emails.send
 * @param {string|null} [p.userId]
 * @returns {Promise<{ok:boolean, id?:number, resend_id?:string|null, error?:string, missingTable?:boolean}>}
 */
export async function recordEmailSend(supabase, p) {
  const row = {
    resend_id: p.resendId || null,
    document_type: p.documentType || 'other',
    document_id: p.documentId === undefined || p.documentId === null || p.documentId === '' ? null : Number(p.documentId),
    document_number: p.documentNumber || null,
    client_id: p.clientId === undefined || p.clientId === null || p.clientId === '' ? null : Number(p.clientId),
    client_name: p.clientName || null,
    recipients: toList(p.recipients),
    cc: toList(p.cc),
    subject: p.subject || null,
    status: EMAIL_STATUS.SENT,
    events: [{ type: 'email.sent', at: new Date().toISOString(), source: 'api', detail: null }],
    sent_at: new Date().toISOString(),
    user_id: p.userId || null,
  };
  if (Number.isNaN(row.document_id)) row.document_id = null;
  if (Number.isNaN(row.client_id)) row.client_id = null;
  try {
    const { data, error } = await supabase.from(EMAIL_SENDS_TABLE).insert(row).select('id, resend_id').single();
    if (error) {
      const missing = isMissingTableError(error);
      console.error(`[email-log] journal NON écrit (${row.document_type} ${row.document_number || ''}):`, error.message);
      return { ok: false, error: error.message, missingTable: missing };
    }
    return { ok: true, id: data.id, resend_id: data.resend_id };
  } catch (e) {
    console.error('[email-log] journal NON écrit:', e.message);
    return { ok: false, error: e.message };
  }
}

/** Avertissement à afficher à l'écran quand le journal n'a pas pu être écrit. */
export function journalWarning(result, what = 'ce courriel') {
  if (!result || result.ok) return null;
  if (result.missingTable) {
    return `Courriel envoyé, mais le suivi de livraison n'est pas actif: la migration 20261222b_create_email_sends.sql n'est pas passée (table email_sends absente). Un rejet par le serveur du client ne sera pas détecté pour ${what}.`;
  }
  return `Courriel envoyé, mais le journal des envois n'a pas pu être écrit (${result.error || 'erreur inconnue'}). Un rejet par le serveur du client ne sera pas détecté pour ${what}.`;
}

/**
 * Applique un événement Resend à l'envoi correspondant (par identifiant Resend).
 * @param {object} supabase
 * @param {object} ev
 * @param {string} ev.resendId
 * @param {string} ev.eventType - 'email.bounced', 'delivered', …
 * @param {string} [ev.at] - ISO
 * @param {string} [ev.detail] - raison (bounce.message)
 * @param {'webhook'|'check'} [ev.source]
 * @returns {Promise<{ok:boolean, found:boolean, changed:boolean, previous?:string, status?:string, row?:object, error?:string, missingTable?:boolean, newlyRejected?:boolean}>}
 */
export async function applyEmailEvent(supabase, { resendId, eventType, at, detail, source = 'webhook' }) {
  if (!resendId) return { ok: false, found: false, changed: false, error: 'resendId manquant' };
  const { data: row, error } = await supabase
    .from(EMAIL_SENDS_TABLE).select(SEND_COLUMNS).eq('resend_id', resendId).maybeSingle();
  if (error) {
    return { ok: false, found: false, changed: false, error: error.message, missingTable: isMissingTableError(error) };
  }
  if (!row) return { ok: true, found: false, changed: false };

  const incoming = statusFromResendEvent(eventType);
  const previous = row.status;
  const status = nextEmailStatus(previous, incoming);
  const when = at || new Date().toISOString();
  const events = Array.isArray(row.events) ? row.events.slice(-49) : [];
  // Idempotence: le même événement (type + date) rejoué par Resend n'est pas ajouté deux fois
  const dup = events.some(e => e && e.type === eventType && e.at === when && (e.detail || null) === (detail || null));
  if (!dup) events.push({ type: eventType, at: when, detail: detail || null, source });

  const update = { events, last_event_at: when };
  const changed = status !== previous;
  if (changed) update.status = status;
  // La raison d'un rejet est conservée; un « delivered » tardif ne l'efface pas
  if (isErrorStatus(status) && detail && (changed || !row.status_detail)) update.status_detail = detail;

  if (dup && !changed) return { ok: true, found: true, changed: false, previous, status, row };

  const { data: saved, error: upErr } = await supabase
    .from(EMAIL_SENDS_TABLE).update(update).eq('id', row.id).select(SEND_COLUMNS).single();
  if (upErr) return { ok: false, found: true, changed: false, previous, status, error: upErr.message };
  return {
    ok: true, found: true, changed, previous, status, row: saved,
    newlyRejected: changed && isErrorStatus(status),
  };
}

/**
 * Vérification ACTIVE auprès de Resend (GET /emails/{id}) et application du `last_event`
 * avec la même règle « jamais de retour en arrière ». Sert au suivi à l'écran après un envoi
 * (toutes les 10 s pendant 3 min) et fonctionne même sans webhook configuré.
 * @param {object} supabase
 * @param {object} resendClient - new Resend(RESEND_API_KEY)
 * @param {object} row - ligne email_sends (avec resend_id)
 */
export async function checkWithResend(supabase, resendClient, row) {
  if (!row?.resend_id || !resendClient?.emails?.get) return { ok: false, row, error: 'vérification impossible' };
  try {
    const { data, error } = await resendClient.emails.get(row.resend_id);
    if (error) return { ok: false, row, error: error.message || String(error) };
    const lastEvent = data?.last_event || null;
    if (!lastEvent) return { ok: true, row, lastEvent: null };
    const detail = detailFromResendPayload(data) || null;
    const res = await applyEmailEvent(supabase, {
      resendId: row.resend_id,
      eventType: `email.${lastEvent}`,
      at: data?.last_event_at || data?.updated_at || new Date().toISOString(),
      detail,
      source: 'check',
    });
    return { ok: res.ok, row: res.row || row, lastEvent, newlyRejected: !!res.newlyRejected, error: res.error };
  } catch (e) {
    return { ok: false, row, error: e.message };
  }
}

/** Dernier envoi par document: { [document_id]: row } */
export async function latestSendsByDocument(supabase, documentType, documentIds) {
  const ids = (documentIds || []).map(Number).filter(n => Number.isFinite(n));
  if (!documentType || ids.length === 0) return { ok: true, byDocument: {} };
  const { data, error } = await supabase
    .from(EMAIL_SENDS_TABLE).select(SEND_COLUMNS)
    .eq('document_type', documentType).in('document_id', ids)
    .order('sent_at', { ascending: false }).limit(ids.length * 20);
  if (error) return { ok: false, byDocument: {}, error: error.message, missingTable: isMissingTableError(error) };
  const byDocument = {};
  for (const r of data || []) {
    if (r.document_id === null || byDocument[r.document_id]) continue;
    byDocument[r.document_id] = r;
  }
  return { ok: true, byDocument };
}

/** Envois par identifiants Resend: { [resend_id]: row } */
export async function sendsByResendIds(supabase, resendIds) {
  const ids = (resendIds || []).map(String).filter(Boolean);
  if (ids.length === 0) return { ok: true, byResendId: {} };
  const { data, error } = await supabase.from(EMAIL_SENDS_TABLE).select(SEND_COLUMNS).in('resend_id', ids);
  if (error) return { ok: false, byResendId: {}, error: error.message, missingTable: isMissingTableError(error) };
  const byResendId = {};
  for (const r of data || []) byResendId[r.resend_id] = r;
  return { ok: true, byResendId };
}

/** Envois d'un client (les plus récents d'abord) + dernier envoi par document. */
export async function sendsForClient(supabase, clientId, limit = 200) {
  const { data, error } = await supabase
    .from(EMAIL_SENDS_TABLE).select(SEND_COLUMNS)
    .eq('client_id', Number(clientId)).order('sent_at', { ascending: false }).limit(limit);
  if (error) return { ok: false, sends: [], latestByDocument: {}, error: error.message, missingTable: isMissingTableError(error) };
  const latestByDocument = {};
  for (const r of data || []) {
    const key = `${r.document_type}:${r.document_id}`;
    if (!latestByDocument[key]) latestByDocument[key] = r;
  }
  return { ok: true, sends: data || [], latestByDocument };
}

/**
 * Alerte au bureau quand un courriel client est rejeté (bounced / complained / failed).
 * Best-effort: n'échoue jamais. Le courriel d'alerte lui-même n'est pas journalisé (sinon boucle).
 */
export async function notifyOfficeOfRejection(resendClient, row) {
  const to = process.env.COMPANY_EMAIL;
  const from = process.env.RESEND_FROM_EMAIL;
  if (!to || !from || !resendClient?.emails?.send || !row) return { ok: false, skipped: true };
  const label = documentLabel(row);
  const sentence = emailStatusSentence(row.status, row.status_detail);
  const recipients = Array.isArray(row.recipients) ? row.recipients.join(', ') : '';
  const subject = `⚠️ Courriel rejeté: ${label}${row.client_name ? ` — ${row.client_name}` : ''}`;
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"></head>
<body style="font-family: Arial, sans-serif; color: #111;">
  <h2 style="color: #b91c1c;">Courriel client non remis</h2>
  <p><strong>Document:</strong> ${esc(label)}<br>
     <strong>Client:</strong> ${esc(row.client_name || '—')}<br>
     <strong>Destinataire(s):</strong> ${esc(recipients || '—')}<br>
     <strong>Envoyé le:</strong> ${esc(fmtQuebec(row.sent_at))}<br>
     <strong>Verdict:</strong> ${esc(sentence)}</p>
  <p><strong>Quoi faire:</strong></p>
  <ol>
    <li>Vérifier l'adresse courriel dans la fiche du client (faute de frappe, employé parti, règle de filtrage chez le client).</li>
    <li>Si le rejet est « dur » (adresse inexistante, politique de l'organisation), Resend a probablement mis l'adresse dans sa liste <strong>Suppressions</strong>: l'en retirer (Dashboard Resend → Suppressions) AVANT de renvoyer, sinon le renvoi rebondit aussitôt sans atteindre le client.</li>
    <li>Renvoyer le document depuis l'application (bouton « Renvoyer »), ou l'envoyer par un autre moyen.</li>
  </ol>
  <p style="color:#666; font-size: 12px;">Message automatique du suivi de livraison (webhook Resend / vérification). Identifiant Resend: ${esc(row.resend_id || '—')}</p>
</body></html>`;
  try {
    const { error } = await resendClient.emails.send({ from, to: [to], subject, html });
    if (error) {
      console.error('[email-log] alerte bureau non envoyée:', error.message);
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (e) {
    console.error('[email-log] alerte bureau non envoyée:', e.message);
    return { ok: false, error: e.message };
  }
}

/** « Facture 23073 », « BT-2612-001 », « État de compte au 2026-12-22 »… */
export function documentLabel(row) {
  const n = row?.document_number || '';
  switch (row?.document_type) {
    case 'invoice': return n ? `Facture ${n}` : 'Facture';
    case 'statement': return n || 'État de compte';
    case 'bcc': return n ? `Confirmation de commande ${n}` : 'Confirmation de commande (BCC)';
    case 'work_order': return n || 'Bon de travail';
    case 'delivery_note': return n || 'Bon de livraison';
    default: return n || 'Courriel';
  }
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function fmtQuebec(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('fr-CA', { timeZone: 'America/Toronto', dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return String(iso);
  }
}
