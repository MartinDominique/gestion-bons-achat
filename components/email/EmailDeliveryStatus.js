/**
 * @file components/email/EmailDeliveryStatus.js
 * @description Suivi de livraison d'UN courriel juste après l'envoi, à placer sous le message
 *              « Envoyé à … ». Interroge /api/email-sends?resend_id=…&check=1 toutes les 10 s
 *              pendant 3 min (lib/utils/emailStatus.js): la vérification active GET /emails/{id}
 *              met le journal à jour, même sans webhook.
 *              - Un premier « delivered » N'ARRÊTE PAS la surveillance: Exchange Online / Google
 *                Workspace acceptent puis peuvent rejeter quelques secondes ou minutes plus tard.
 *                Libellé pendant la surveillance: « Accepté par le serveur du destinataire »,
 *                jamais « livré ».
 *              - Bascule en rouge « Rejeté par le serveur du destinataire — <raison> » si Resend
 *                change d'avis (bounced / complained / failed). Fin de la surveillance.
 *              - Après 3 min sans rejet: « Livré (aucun rejet signalé en 3 min) ».
 *              Réutilisable: factures, états de compte, BT/BL, BCC. Tablette: 44 px, texte lisible.
 * @version 1.0.0
 * @date 2026-12-22
 * @changelog
 *   1.0.0 - Version initiale (audit suivi de livraison des courriels)
 */
'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, CheckCircle2, AlertTriangle, XCircle, MailCheck, Clock } from 'lucide-react';
import {
  EMAIL_STATUS, isErrorStatus, emailStatusSentence, shouldKeepWatching,
  WATCH_INTERVAL_MS, WATCH_DURATION_MS,
} from '../../lib/utils/emailStatus';

/**
 * @param {object} props
 * @param {string|null} props.resendId - identifiant Resend du courriel (data.id)
 * @param {string} [props.recipients] - « a@b.com, c@d.com » (affiché)
 * @param {string} [props.documentLabel] - « Facture 23073 »
 * @param {string|null} [props.journalWarning] - avertissement du serveur si le journal n'a pas été écrit
 * @param {(status:string, send:object)=>void} [props.onStatus] - appelé à chaque changement
 * @param {boolean} [props.compact] - une seule ligne
 * @param {string} [props.className]
 */
export default function EmailDeliveryStatus({
  resendId, recipients, documentLabel, journalWarning, onStatus, compact = false, className = '',
}) {
  const [send, setSend] = useState(null);
  const [status, setStatus] = useState(EMAIL_STATUS.SENT);
  const [detail, setDetail] = useState(null);
  const [watching, setWatching] = useState(!!resendId);
  const [elapsed, setElapsed] = useState(0);
  const [available, setAvailable] = useState(true);
  const [netError, setNetError] = useState(null);
  const startRef = useRef(Date.now());
  const onStatusRef = useRef(onStatus);
  onStatusRef.current = onStatus;

  useEffect(() => {
    if (!resendId) { setWatching(false); return undefined; }
    let cancelled = false;
    startRef.current = Date.now();
    setStatus(EMAIL_STATUS.SENT);
    setDetail(null);
    setWatching(true);
    setElapsed(0);

    const tick = async () => {
      const ms = Date.now() - startRef.current;
      setElapsed(ms);
      try {
        const res = await fetch(`/api/email-sends?resend_id=${encodeURIComponent(resendId)}&check=1`, { cache: 'no-store' });
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (json.available === false) { setAvailable(false); setWatching(false); return; }
        if (json.success && json.found && json.send) {
          setSend(json.send);
          setNetError(null);
          if (json.send.status !== status) onStatusRef.current?.(json.send.status, json.send);
          setStatus(json.send.status);
          setDetail(json.send.status_detail || null);
          if (!shouldKeepWatching(json.send.status, ms)) setWatching(false);
          return;
        }
        if (json.success && json.found === false) {
          // Journal sans cette ligne (écrit en échec): rien à surveiller
          setAvailable(false); setWatching(false); return;
        }
        setNetError(json.error || 'Vérification impossible');
      } catch (e) {
        if (!cancelled) setNetError('Vérification impossible (connexion)');
      }
      if (!cancelled && Date.now() - startRef.current >= WATCH_DURATION_MS) setWatching(false);
    };

    tick();
    const id = setInterval(() => {
      if (cancelled) return;
      if (Date.now() - startRef.current >= WATCH_DURATION_MS + WATCH_INTERVAL_MS) { clearInterval(id); return; }
      tick();
    }, WATCH_INTERVAL_MS);
    return () => { cancelled = true; clearInterval(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resendId]);

  useEffect(() => {
    if (!watching) return undefined;
    const t = setInterval(() => setElapsed(Date.now() - startRef.current), 1000);
    return () => clearInterval(t);
  }, [watching]);

  if (!resendId) {
    return journalWarning ? (
      <div className={`flex items-start gap-2 text-xs text-amber-700 dark:text-amber-400 ${className}`}>
        <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
        <span>{journalWarning}</span>
      </div>
    ) : null;
  }

  const remaining = Math.max(0, Math.ceil((WATCH_DURATION_MS - elapsed) / 1000));
  const error = isErrorStatus(status);
  const finalOk = !watching && !error && status === EMAIL_STATUS.DELIVERED;

  let Icon = Loader2;
  let tone = 'text-gray-700 dark:text-gray-300 bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700';
  let title;
  if (error) {
    Icon = XCircle;
    tone = 'text-red-800 dark:text-red-200 bg-red-50 dark:bg-red-900/30 border-red-300 dark:border-red-800';
    title = emailStatusSentence(status, detail);
  } else if (finalOk) {
    Icon = CheckCircle2;
    tone = 'text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-900/30 border-emerald-300 dark:border-emerald-800';
    title = 'Livré (aucun rejet signalé en 3 min)';
  } else if (status === EMAIL_STATUS.DELIVERED) {
    Icon = MailCheck;
    tone = 'text-blue-800 dark:text-blue-200 bg-blue-50 dark:bg-blue-900/30 border-blue-300 dark:border-blue-800';
    title = 'Accepté par le serveur du destinataire';
  } else if (status === EMAIL_STATUS.DELAYED) {
    Icon = Clock;
    tone = 'text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-900/30 border-amber-300 dark:border-amber-800';
    title = emailStatusSentence(status, detail);
  } else if (!watching && !available) {
    Icon = AlertTriangle;
    tone = 'text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-900/30 border-amber-300 dark:border-amber-800';
    title = journalWarning || 'Suivi de livraison indisponible pour ce courriel';
  } else if (!watching) {
    Icon = MailCheck;
    tone = 'text-gray-700 dark:text-gray-300 bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700';
    title = 'Remis à Resend; aucun accusé du serveur du destinataire en 3 min (vérifier plus tard dans la liste)';
  } else {
    title = 'Remis à Resend, en attente du serveur du destinataire';
  }

  const spin = watching && !error && Icon === Loader2;

  return (
    <div className={`rounded-lg border px-3 py-2 min-h-[44px] flex items-start gap-2 text-sm ${tone} ${className}`} role="status" aria-live="polite">
      <Icon className={`w-4 h-4 flex-shrink-0 mt-0.5 ${spin ? 'animate-spin' : ''}`} />
      <div className="min-w-0 flex-1">
        <div className="font-medium leading-snug">
          {documentLabel ? <span className="opacity-80">{documentLabel} · </span> : null}
          {title}
        </div>
        {!compact && recipients && (
          <div className="text-xs opacity-80 truncate" title={recipients}>À: {recipients}</div>
        )}
        {!compact && watching && !error && (
          <div className="text-xs opacity-80 flex items-center gap-1">
            <Loader2 className="w-3 h-3 animate-spin" />
            Surveillance d&apos;un rejet tardif encore {remaining} s
            {status === EMAIL_STATUS.DELIVERED ? ' (le serveur peut encore refuser le message)' : ''}
          </div>
        )}
        {!compact && error && (
          <div className="text-xs mt-0.5">
            Vérifier l&apos;adresse, retirer l&apos;adresse de la liste Suppressions de Resend si le rejet est dur, puis renvoyer.
          </div>
        )}
        {!compact && netError && watching && (
          <div className="text-xs opacity-70">{netError}</div>
        )}
      </div>
    </div>
  );
}
