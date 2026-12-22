/**
 * @file components/email/EmailStatusBadge.js
 * @description Pastille du DERNIER statut d'envoi d'un document (liste BT/BL, Factures, historique
 *              des relevés, BCC): « Rejeté » rouge (raison en infobulle), « Livré » vert,
 *              « Accepté » bleu, « Retardé » ambre, « Envoyé » gris. Rien si aucun envoi connu.
 *              Lecture seule: les données viennent de useEmailSendStatuses() (1 requête par liste).
 * @version 1.0.0
 * @date 2026-12-22
 * @changelog
 *   1.0.0 - Version initiale (audit suivi de livraison des courriels)
 */
'use client';

import { XCircle, CheckCircle2, MailCheck, Clock, Mail } from 'lucide-react';
import { EMAIL_STATUS, emailStatusLabel, emailStatusSentence, isErrorStatus } from '../../lib/utils/emailStatus';

function fmt(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('fr-CA', { timeZone: 'America/Toronto', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  } catch { return ''; }
}

/**
 * @param {object} props
 * @param {object|null} props.send - ligne email_sends (status, status_detail, sent_at, recipients)
 * @param {boolean} [props.showLabel=true]
 * @param {string} [props.className]
 */
export default function EmailStatusBadge({ send, showLabel = true, className = '' }) {
  if (!send || !send.status) return null;
  const status = send.status;
  const error = isErrorStatus(status);
  let Icon = Mail;
  let cls = 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200';
  if (error) { Icon = XCircle; cls = 'bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-200 ring-1 ring-red-300 dark:ring-red-700'; }
  else if (status === EMAIL_STATUS.DELIVERED) { Icon = CheckCircle2; cls = 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200'; }
  else if (status === EMAIL_STATUS.DELAYED) { Icon = Clock; cls = 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'; }
  else { Icon = MailCheck; }

  const recipients = Array.isArray(send.recipients) ? send.recipients.join(', ') : '';
  const title = `Courriel ${fmt(send.sent_at)}${recipients ? ` à ${recipients}` : ''}: ${emailStatusSentence(status, send.status_detail)}`;
  const label = error ? `Courriel ${emailStatusLabel(status).toLowerCase()}` : emailStatusLabel(status);

  return (
    <span
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap ${cls} ${className}`}
      title={title}
      aria-label={title}
    >
      <Icon className="w-3 h-3" />
      {showLabel && label}
    </span>
  );
}
