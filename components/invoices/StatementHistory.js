/**
 * @file components/invoices/StatementHistory.js
 * @description Section « Historique » de la fiche État de compte d'un client (sous les factures)
 *              - Relevés envoyés: date et heure d'envoi, « relevé au », destinataires, factures
 *                incluses, solde, intérêts (facturés ou non), total réclamé, bouton PDF (URL
 *                signée fraîche). Clic sur une ligne = détail des factures figurant sur ce relevé
 *                (N°, retard et intérêt À CE MOMENT, figés)
 *              - Paiements reçus: TOUS les paiements du client (factures payées comprises),
 *                regroupés par saisie: date, mode, N° chèque/virement, note, montant, escompte,
 *                factures réglées avec « reçu n j après l'échéance »
 *              - Les deux listes sont repliées par défaut (pastille avec le nombre); les
 *                12 derniers mois d'abord, « Voir tout » pour le reste
 *              - Tablette/cellulaire: cartes, touch targets 44 px
 *              - Données: GET /api/statements/[clientId]/history (chargé par ClientStatementView)
 * @version 1.1.0
 * @date 2026-12-22
 * @changelog
 *   1.1.0 - Suivi de livraison: pastille du statut du courriel (Livré / Accepté / Rejeté + raison) sur chaque
 *           relevé envoyé (prop sendStatuses: { [statement_sends.id]: ligne email_sends })
 *   1.0.0 - Version initiale (demande Martin 2026-12-19: savoir quand et quoi a été envoyé
 *           aux clients qui paient mal, avant de leur charger des intérêts)
 */

'use client';

import { useState } from 'react';
import {
  History, Send, Wallet, ChevronDown, ChevronRight, FileText, Loader2, Clock, CheckCircle, Hash,
} from 'lucide-react';
import { paymentMethodLabel } from '../../lib/constants/paymentMethods';
import { paymentDelay, delayLabel } from '../../lib/utils/paymentDelay';
import EmailStatusBadge from '../email/EmailStatusBadge';

const fmtCurrency = (amount) =>
  new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD' }).format(amount || 0);

const MONTHS_FR = ['', 'jan.', 'fév.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const fmtDate = (dateStr) => {
  if (!dateStr) return '-';
  const [y, m, d] = String(dateStr).slice(0, 10).split('-');
  return `${parseInt(d)} ${MONTHS_FR[parseInt(m)]} ${y}`;
};
// Date + heure au fuseau Québec (ex: « 19 déc. 2026 à 14 h 02 »)
const fmtDateTime = (iso) => {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  const date = new Intl.DateTimeFormat('fr-CA', {
    timeZone: 'America/Toronto', day: 'numeric', month: 'short', year: 'numeric',
  }).format(d);
  const time = new Intl.DateTimeFormat('fr-CA', {
    timeZone: 'America/Toronto', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(d).replace(':', ' h ');
  return `${date} à ${time}`;
};

// Fenêtre « récents » (12 mois) pour ne pas dérouler des années d'historique d'un coup
const RECENT_MONTHS = 12;
const isRecent = (dateStr) => {
  if (!dateStr) return true;
  const limit = new Date();
  limit.setMonth(limit.getMonth() - RECENT_MONTHS);
  return new Date(String(dateStr).slice(0, 10) + 'T12:00:00Z') >= limit;
};

/** Résumé d'un envoi: « 6 factures · solde 22 123,09 $ · intérêts 266,60 $ facturés ». */
function SendSummary({ s }) {
  const count = s.open_count + (s.credit_count || 0);
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-gray-600 dark:text-gray-400">
      <span>{count} facture{count > 1 ? 's' : ''}{s.credit_count > 0 ? ` (dont ${s.credit_count} crédit)` : ''}</span>
      <span>Solde: <strong className="text-gray-900 dark:text-gray-100">{fmtCurrency(s.balance)}</strong></span>
      {s.interest > 0 && (
        s.include_interest ? (
          <span className="text-amber-600 dark:text-amber-400">Intérêts facturés: {fmtCurrency(s.interest)}</span>
        ) : (
          <span className="text-emerald-700 dark:text-emerald-400">Sans intérêts (non facturés: {fmtCurrency(s.interest)})</span>
        )
      )}
      <span>Total réclamé: <strong className="text-gray-900 dark:text-gray-100">{fmtCurrency(s.total_due)}</strong></span>
    </div>
  );
}

function SendRow({ s, onPdf, pdfBusy, emailSend }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-lg border border-indigo-200 dark:border-indigo-900/60 bg-white dark:bg-gray-800">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="w-full text-left px-3 py-2.5 min-h-[44px] flex items-start gap-2 hover:bg-indigo-50/60 dark:hover:bg-indigo-900/10 rounded-lg"
        title={open ? 'Masquer les factures de ce relevé' : 'Voir les factures de ce relevé'}
      >
        {open
          ? <ChevronDown className="w-4 h-4 mt-0.5 text-indigo-500 flex-shrink-0" />
          : <ChevronRight className="w-4 h-4 mt-0.5 text-indigo-500 flex-shrink-0" />}
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="text-sm font-semibold text-gray-900 dark:text-gray-100">
              Envoyé le {fmtDateTime(s.sent_at)}
            </span>
            <span className="text-xs text-gray-500 dark:text-gray-400">· relevé au {fmtDate(s.statement_date)}</span>
            <EmailStatusBadge send={emailSend} />
          </div>
          <div className="text-xs text-gray-600 dark:text-gray-400 truncate">
            À: {s.sent_to.length > 0 ? s.sent_to.join(', ') : '—'}
            {s.cc && <span className="text-gray-400 dark:text-gray-500"> · copie bureau</span>}
          </div>
          <div className="mt-0.5"><SendSummary s={s} /></div>
        </div>
      </button>

      {open && (
        <div className="px-3 pb-3 pt-1 border-t border-indigo-100 dark:border-indigo-900/40">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-semibold text-gray-700 dark:text-gray-300">
              Factures sur ce relevé (situation au moment de l&apos;envoi)
            </span>
            {s.has_pdf && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onPdf(s.id); }}
                disabled={pdfBusy === s.id}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 hover:bg-blue-200 dark:hover:bg-blue-900/50 disabled:opacity-50"
                title="Ouvrir le PDF tel qu'envoyé"
              >
                {pdfBusy === s.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
                PDF envoyé
              </button>
            )}
          </div>
          {s.invoices.length === 0 ? (
            <p className="text-xs text-gray-500 dark:text-gray-400">Détail non conservé pour cet envoi.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-gray-500 dark:text-gray-400">
                    <th className="text-left font-medium py-1 pr-2">Facture</th>
                    <th className="text-left font-medium py-1 pr-2 hidden sm:table-cell">Échéance</th>
                    <th className="text-right font-medium py-1 pr-2">Solde</th>
                    <th className="text-right font-medium py-1 pr-2">Retard</th>
                    <th className="text-right font-medium py-1">Intérêt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                  {s.invoices.map(inv => (
                    <tr key={inv.invoice_id || inv.invoice_number}>
                      <td className="py-1 pr-2 font-mono text-gray-900 dark:text-gray-100 whitespace-nowrap">
                        {inv.is_credit ? 'Crédit ' : ''}{inv.invoice_number}
                        {inv.source_number && <span className="text-gray-400 dark:text-gray-500 font-normal"> {inv.source_number}</span>}
                      </td>
                      <td className="py-1 pr-2 text-gray-600 dark:text-gray-400 hidden sm:table-cell whitespace-nowrap">{fmtDate(inv.due_date)}</td>
                      <td className="py-1 pr-2 text-right text-gray-900 dark:text-gray-100 whitespace-nowrap">{fmtCurrency(inv.balance)}</td>
                      <td className="py-1 pr-2 text-right whitespace-nowrap">
                        {inv.days_overdue > 0
                          ? <span className="text-red-600 dark:text-red-400">{inv.days_overdue} j</span>
                          : <span className="text-gray-400">—</span>}
                      </td>
                      <td className="py-1 text-right whitespace-nowrap">
                        {inv.interest > 0
                          ? <span className="text-amber-600 dark:text-amber-400">{fmtCurrency(inv.interest)}</span>
                          : <span className="text-gray-400">—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function PaymentRow({ p }) {
  return (
    <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-gray-800 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <CheckCircle className="w-4 h-4 text-emerald-500 flex-shrink-0" />
        <span className="text-sm font-semibold text-gray-900 dark:text-gray-100">{fmtDate(p.payment_date)}</span>
        <span className="text-sm font-bold text-emerald-700 dark:text-emerald-300">{fmtCurrency(p.amount)}</span>
        {p.discount > 0 && (
          <span className="text-xs text-gray-500 dark:text-gray-400">+ escompte {fmtCurrency(p.discount)} = {fmtCurrency(p.credited)}</span>
        )}
        <span className="text-xs text-gray-600 dark:text-gray-400">· {paymentMethodLabel(p.method) || p.method || '—'}</span>
        {p.reference && (
          <span className="inline-flex items-center gap-0.5 text-xs font-mono text-gray-700 dark:text-gray-300">
            <Hash className="w-3 h-3" />{p.reference}
          </span>
        )}
      </div>
      {p.notes && <div className="text-xs text-gray-500 dark:text-gray-400 italic mt-0.5 pl-6">{p.notes}</div>}
      <div className="mt-1 pl-6 space-y-0.5">
        {p.lines.map(l => {
          const d = l.is_credit ? null : paymentDelay(l.due_date, p.payment_date);
          const label = l.is_credit ? null : delayLabel(l.due_date, p.payment_date);
          return (
            <div key={l.payment_id} className="flex flex-wrap items-center gap-x-2 text-xs text-gray-600 dark:text-gray-400">
              <span className="font-mono text-gray-800 dark:text-gray-200">
                {l.is_credit ? 'Crédit ' : 'Facture '}{l.invoice_number}
              </span>
              {l.client_label && (
                <span className="inline-flex items-center rounded-full bg-sky-100 dark:bg-sky-900/40 text-sky-700 dark:text-sky-300 px-1.5 py-0 text-[11px]">
                  {l.client_label}
                </span>
              )}
              {p.lines.length > 1 && <span>{fmtCurrency(l.amount)}{l.discount_applied > 0 ? ` (+ ${fmtCurrency(l.discount_applied)})` : ''}</span>}
              {label && (
                <span className={d && d.late > 0 ? 'text-red-500 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}>
                  {label}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * @param {object} props
 * @param {object|null} props.history - données de /api/statements/[clientId]/history
 * @param {boolean} props.loading
 * @param {string|null} props.error
 * @param {(sendId:number)=>void} props.onOpenPdf
 * @param {number|null} props.pdfBusy - id de l'envoi dont le PDF se charge
 * @param {object} [props.sendStatuses] - { [statement_sends.id]: ligne email_sends } (suivi de livraison)
 */
export default function StatementHistory({ history, loading, error, onOpenPdf, pdfBusy, sendStatuses = {} }) {
  const [showSends, setShowSends] = useState(false);
  const [showPayments, setShowPayments] = useState(false);
  const [allSends, setAllSends] = useState(false);
  const [allPayments, setAllPayments] = useState(false);

  const sends = history?.sends || [];
  const payments = history?.payments || [];
  const recentSends = allSends ? sends : sends.filter(s => isRecent(s.sent_at));
  const recentPayments = allPayments ? payments : payments.filter(p => isRecent(p.payment_date));
  const lastSend = sends[0] || null;

  return (
    <div className="border border-gray-200 dark:border-gray-700 rounded-xl bg-gray-50/60 dark:bg-gray-800/40">
      <div className="px-3 sm:px-4 py-3 flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-200 flex items-center gap-2">
          <History className="w-4 h-4" /> Historique
        </h3>
        {loading && <Loader2 className="w-4 h-4 animate-spin text-gray-400" />}
        {!loading && lastSend && (
          <span className="text-xs text-gray-500 dark:text-gray-400">
            Dernier relevé envoyé le <strong className="text-gray-700 dark:text-gray-300">{fmtDate(lastSend.sent_at)}</strong>
          </span>
        )}
        {!loading && !lastSend && history?.sends_available && (
          <span className="text-xs text-gray-500 dark:text-gray-400">Aucun relevé envoyé depuis le 19 déc. 2026</span>
        )}
      </div>

      {error && (
        <div className="mx-3 mb-3 text-xs text-red-600 dark:text-red-400">{error}</div>
      )}
      {history && history.sends_available === false && (
        <div className="mx-3 mb-3 text-xs text-amber-700 dark:text-amber-400">
          Historique des relevés indisponible: la migration <code>20261219_create_statement_sends.sql</code> n&apos;est pas passée.
        </div>
      )}

      <div className="px-3 sm:px-4 pb-3 space-y-2">
        {/* Relevés envoyés */}
        <div>
          <button
            type="button"
            onClick={() => setShowSends(v => !v)}
            className="w-full min-h-[44px] flex items-center gap-2 px-2 py-2 rounded-lg text-left hover:bg-indigo-50 dark:hover:bg-indigo-900/10"
          >
            {showSends ? <ChevronDown className="w-4 h-4 text-gray-500" /> : <ChevronRight className="w-4 h-4 text-gray-500" />}
            <Send className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span className="text-sm font-medium text-gray-800 dark:text-gray-200">Relevés envoyés</span>
            <span className="inline-flex items-center justify-center min-w-[1.5rem] px-1.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300">
              {sends.length}
            </span>
          </button>
          {showSends && (
            <div className="mt-1 space-y-2 pl-1">
              {sends.length === 0 ? (
                <p className="text-xs text-gray-500 dark:text-gray-400 px-2 pb-1">
                  Aucun relevé envoyé par courriel n&apos;est enregistré pour ce client (les aperçus PDF ne comptent pas).
                </p>
              ) : (
                <>
                  {recentSends.map(s => <SendRow key={s.id} s={s} onPdf={onOpenPdf} pdfBusy={pdfBusy} emailSend={sendStatuses[s.id]} />)}
                  {!allSends && recentSends.length < sends.length && (
                    <button
                      type="button"
                      onClick={() => setAllSends(true)}
                      className="min-h-[36px] text-xs text-indigo-700 dark:text-indigo-300 underline decoration-dotted px-2"
                    >
                      Voir tout ({sends.length - recentSends.length} de plus, avant {RECENT_MONTHS} mois)
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {/* Paiements reçus */}
        <div>
          <button
            type="button"
            onClick={() => setShowPayments(v => !v)}
            className="w-full min-h-[44px] flex items-center gap-2 px-2 py-2 rounded-lg text-left hover:bg-emerald-50 dark:hover:bg-emerald-900/10"
          >
            {showPayments ? <ChevronDown className="w-4 h-4 text-gray-500" /> : <ChevronRight className="w-4 h-4 text-gray-500" />}
            <Wallet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span className="text-sm font-medium text-gray-800 dark:text-gray-200">Paiements reçus</span>
            <span className="inline-flex items-center justify-center min-w-[1.5rem] px-1.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300">
              {payments.length}
            </span>
            {history?.legacy_paid_count > 0 && (
              <span className="text-[11px] text-gray-500 dark:text-gray-400 hidden sm:inline">
                · {history.legacy_paid_count} facture{history.legacy_paid_count > 1 ? 's' : ''} payée{history.legacy_paid_count > 1 ? 's' : ''} avant juin 2026 (sans détail)
              </span>
            )}
          </button>
          {showPayments && (
            <div className="mt-1 space-y-2 pl-1">
              {payments.length === 0 ? (
                <p className="text-xs text-gray-500 dark:text-gray-400 px-2 pb-1 flex items-center gap-1">
                  <Clock className="w-3 h-3" /> Aucun paiement enregistré pour ce client.
                </p>
              ) : (
                <>
                  {recentPayments.map(p => <PaymentRow key={p.key} p={p} />)}
                  {!allPayments && recentPayments.length < payments.length && (
                    <button
                      type="button"
                      onClick={() => setAllPayments(true)}
                      className="min-h-[36px] text-xs text-emerald-700 dark:text-emerald-300 underline decoration-dotted px-2"
                    >
                      Voir tout ({payments.length - recentPayments.length} de plus, avant {RECENT_MONTHS} mois)
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
