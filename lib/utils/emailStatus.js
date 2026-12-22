/**
 * @file lib/utils/emailStatus.js
 * @description Suivi de livraison des courriels (Resend) — règles PURES, testées (npm test).
 *              - Statuts internes d'un envoi (journal `email_sends`): sent → delivered, delayed,
 *                et les états d'ERREUR bounced / complained / failed, qui sont terminaux.
 *              - nextEmailStatus(): un événement « delivered » n'écrase JAMAIS une erreur déjà
 *                posée (événements Resend dans le désordre, rejet tardif Exchange / Google).
 *              - Correspondance événements webhook (email.delivered, email.bounced…) et
 *                `last_event` de GET /emails/{id} → statut interne.
 *              - Raison lisible d'un rejet (data.bounce.message) et libellés fr-CA pour l'écran.
 *              Aucune dépendance: utilisable côté serveur (webhook, API) et côté client (badges).
 * @version 1.0.0
 * @date 2026-12-22
 * @changelog
 *   1.0.0 - Version initiale (audit suivi de livraison des courriels)
 */

/** Statuts internes d'un envoi. */
export const EMAIL_STATUS = Object.freeze({
  SENT: 'sent',             // accepté par Resend (appel API réussi), rien d'autre connu
  DELIVERED: 'delivered',   // accepté par le serveur du destinataire (peut encore être rejeté)
  DELAYED: 'delayed',       // remise retardée (serveur du destinataire injoignable / greylisting)
  BOUNCED: 'bounced',       // rejeté par le serveur du destinataire
  COMPLAINED: 'complained', // signalé comme indésirable par le destinataire
  FAILED: 'failed',         // Resend n'a pas pu l'envoyer
});

/** États terminaux d'erreur: jamais écrasés par un « delivered » ultérieur. */
export const ERROR_STATUSES = Object.freeze([
  EMAIL_STATUS.BOUNCED, EMAIL_STATUS.COMPLAINED, EMAIL_STATUS.FAILED,
]);

/** Rang de « gravité »: un événement ne fait jamais reculer le statut. */
const RANK = {
  [EMAIL_STATUS.SENT]: 0,
  [EMAIL_STATUS.DELAYED]: 1,
  [EMAIL_STATUS.DELIVERED]: 2,
  [EMAIL_STATUS.COMPLAINED]: 3,
  [EMAIL_STATUS.FAILED]: 3,
  [EMAIL_STATUS.BOUNCED]: 3,
};

export function isErrorStatus(status) {
  return ERROR_STATUSES.includes(status);
}

/**
 * Statut interne correspondant à un type d'événement webhook Resend
 * (`email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced`, `email.complained`,
 * `email.failed`), ou à un `last_event` de GET /emails/{id} (`sent`, `delivered`, `delivery_delayed`,
 * `bounced`, `complained`, `failed`, `queued`, `scheduled`, `canceled`).
 * @returns {string|null} null si l'événement n'intéresse pas le suivi
 */
export function statusFromResendEvent(eventType) {
  const t = String(eventType || '').toLowerCase().replace(/^email\./, '');
  switch (t) {
    case 'sent':
    case 'queued':
    case 'scheduled':
      return EMAIL_STATUS.SENT;
    case 'delivered':
      return EMAIL_STATUS.DELIVERED;
    case 'delivery_delayed':
    case 'delayed':
      return EMAIL_STATUS.DELAYED;
    case 'bounced':
      return EMAIL_STATUS.BOUNCED;
    case 'complained':
      return EMAIL_STATUS.COMPLAINED;
    case 'failed':
    case 'canceled':
    case 'cancelled':
      return EMAIL_STATUS.FAILED;
    default:
      return null;
  }
}

/**
 * Prochain statut du journal après un événement.
 * Règles:
 *  - une erreur déjà posée (bounced / complained / failed) reste: « delivered », « delayed » ou
 *    « sent » reçus après coup ne l'écrasent pas (webhooks dans le désordre);
 *  - « delivered » puis « bounced » (rejet tardif Exchange Online / Google Workspace) → bounced;
 *  - « delivered » puis « delayed » → delivered reste (un retard n'annule pas une acceptation);
 *  - un événement inconnu ou null ne change rien.
 * @param {string} current - statut actuel du journal
 * @param {string|null} incoming - statut déduit de l'événement (statusFromResendEvent)
 * @returns {string} le statut à enregistrer
 */
export function nextEmailStatus(current, incoming) {
  const cur = RANK[current] !== undefined ? current : EMAIL_STATUS.SENT;
  if (!incoming || RANK[incoming] === undefined) return cur;
  if (isErrorStatus(cur)) return cur;           // terminal: rien ne l'écrase
  if (isErrorStatus(incoming)) return incoming; // une erreur gagne toujours
  return RANK[incoming] >= RANK[cur] ? incoming : cur;
}

/**
 * Raison lisible d'un événement (surtout le rejet): `data.bounce.message`, sinon type/sous-type,
 * sinon la raison d'échec. Vide pour les événements sans raison (delivered…).
 * Exemple réel: « 550 5.7.1 TRANSPORT.RULES.RejectMessage; the message was rejected by organization policy ».
 * @param {object} payload - corps du webhook Resend ({ type, data }) ou objet de GET /emails/{id}
 */
export function detailFromResendPayload(payload) {
  const data = payload?.data || payload || {};
  const bounce = data.bounce || null;
  const parts = [];
  if (bounce) {
    if (bounce.message) parts.push(String(bounce.message).trim());
    const kind = [bounce.type, bounce.subType || bounce.sub_type].filter(Boolean).join(' / ');
    if (kind && !parts.length) parts.push(kind);
    else if (kind) parts.push(`(${kind})`);
  }
  if (!parts.length && data.failed?.reason) parts.push(String(data.failed.reason).trim());
  if (!parts.length && data.reason) parts.push(String(data.reason).trim());
  return parts.join(' ').slice(0, 1000);
}

/** Libellé court fr-CA d'un statut, pour une pastille dans une liste. */
export function emailStatusLabel(status) {
  switch (status) {
    case EMAIL_STATUS.DELIVERED: return 'Livré';
    case EMAIL_STATUS.DELAYED: return 'Retardé';
    case EMAIL_STATUS.BOUNCED: return 'Rejeté';
    case EMAIL_STATUS.COMPLAINED: return 'Indésirable';
    case EMAIL_STATUS.FAILED: return 'Échec';
    case EMAIL_STATUS.SENT:
    default: return 'Envoyé';
  }
}

/** Phrase complète fr-CA (suivi juste après l'envoi, infobulles). */
export function emailStatusSentence(status, detail) {
  const reason = detail ? ` — ${detail}` : '';
  switch (status) {
    case EMAIL_STATUS.DELIVERED: return 'Accepté par le serveur du destinataire';
    case EMAIL_STATUS.DELAYED: return `Remise retardée par le serveur du destinataire${reason}`;
    case EMAIL_STATUS.BOUNCED: return `Rejeté par le serveur du destinataire${reason}`;
    case EMAIL_STATUS.COMPLAINED: return 'Signalé comme indésirable par le destinataire';
    case EMAIL_STATUS.FAILED: return `Envoi impossible${reason}`;
    case EMAIL_STATUS.SENT:
    default: return 'Remis à Resend, en attente du serveur du destinataire';
  }
}

/**
 * Fenêtre de surveillance active après un envoi: un serveur Exchange Online / Google Workspace
 * accepte le courriel puis peut le rejeter quelques secondes ou minutes plus tard.
 */
export const WATCH_INTERVAL_MS = 10_000;  // vérification toutes les 10 s
export const WATCH_DURATION_MS = 180_000; // pendant 3 min

/**
 * Faut-il continuer à surveiller un envoi?
 * @param {string} status - statut courant
 * @param {number} elapsedMs - temps écoulé depuis l'envoi
 */
export function shouldKeepWatching(status, elapsedMs) {
  if (isErrorStatus(status)) return false;        // verdict final connu
  return elapsedMs < WATCH_DURATION_MS;            // « delivered » n'arrête PAS la surveillance
}
