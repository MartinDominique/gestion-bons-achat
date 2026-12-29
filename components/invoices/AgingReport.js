/**
 * @file components/invoices/AgingReport.js
 * @description Onglet « Âge des comptes » du module Facturation (lecture seule).
 *              - Date du rapport (défaut: aujourd'hui, Québec; raccourcis « Fin du mois dernier »,
 *                « Aujourd'hui ») + base des tranches: Date de facture (Acomba) / Échéance (relevé)
 *              - Sommaire: une ligne par client payeur (factures, montant dû, tranches), TOTAUX + %
 *                par tranche, trié par solde décroissant; clic sur la ligne = détail du client
 *              - Détail par client: une ligne par facture ouverte (date, numéro, réf., échéance,
 *                montant, payé, solde, jours, tranche) + tableau des tranches
 *              - PDF sommaire, PDF « tous les détails » (sommaire en 1re page, puis une page par
 *                client), PDF d'un client, CSV sommaire et CSV détail (format Excel fr-CA) — tout
 *                côté client
 *              - Données: GET /api/reports/aging (lib/services/aging-report.js, mêmes soldes que
 *                l'état de compte). Desktop: tableaux; tablette/cellulaire: cartes, 44 px
 * @version 1.1.0
 * @date 2026-12-29
 * @changelog
 *   1.1.0 - « Imprimer tous les détails »: le sommaire de tous les clients en première page, puis une
 *           page par client (withSummary). PDF sommaire et PDF d'un client inchangés
 *   1.0.0 - Version initiale
 */

'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { RefreshCw, AlertCircle, Download, FileText, Table2, ArrowLeft, ChevronRight, Users, Calendar } from 'lucide-react';
import { rowClick, ROW_CLICK_CLASS } from '../../lib/utils/rowClick';
import { loadLogoBase64Client } from '../../lib/services/pdf-common';
import { buildAgingSummaryDoc, buildAgingDetailDoc } from '../../lib/services/aging-pdf';
import { summaryCsv, detailCsv } from '../../lib/utils/agingCsv';
import { BASIS_LABELS } from '../../lib/utils/agingBuckets';

const fmtCurrency = (amount) =>
  new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD' }).format(amount || 0);
const fmtPct = (p) => `${(Number(p) || 0).toFixed(2).replace('.', ',')} %`;

const MONTHS_FR = ['', 'janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const fmtDate = (ymd) => {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd || '-';
  const [y, m, d] = ymd.split('-');
  return `${parseInt(d, 10)} ${MONTHS_FR[parseInt(m, 10)]} ${y}`;
};

/** Date du jour YYYY-MM-DD (fuseau Québec). */
function todayQuebec() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

/** Dernier jour du mois précédent (YYYY-MM-DD). */
function endOfLastMonth() {
  const [y, m] = todayQuebec().split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, 0, 12)); // jour 0 du mois courant = dernier jour du mois précédent
  return d.toISOString().slice(0, 10);
}

const balanceClass = (v) => (v < -0.005
  ? 'text-green-700 dark:text-green-400'
  : v > 0.005 ? 'text-gray-900 dark:text-gray-100' : 'text-gray-500 dark:text-gray-400');

const amountClass = (v) => (Math.abs(v) < 0.005
  ? 'text-gray-400 dark:text-gray-500'
  : v < 0 ? 'text-green-700 dark:text-green-400' : 'text-gray-900 dark:text-gray-100');

function downloadBlob(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const safeName = (s) => String(s || 'client').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

export default function AgingReport() {
  const [asOf, setAsOf] = useState(() => todayQuebec());
  const [basis, setBasis] = useState('invoice');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);   // clé du bouton en cours (PDF/CSV)
  const [notice, setNotice] = useState(null);
  const [openClientId, setOpenClientId] = useState(null);

  const fetchReport = useCallback(async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) {
      setError('Date du rapport invalide');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/reports/aging?as_of=${encodeURIComponent(asOf)}&basis=${encodeURIComponent(basis)}`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        setError(json.error || `Erreur serveur (${res.status})`);
        return;
      }
      setReport(json.data);
    } catch (e) {
      console.error('Erreur rapport âge des comptes:', e);
      setError('Impossible de charger le rapport');
    } finally {
      setLoading(false);
    }
  }, [asOf, basis]);

  useEffect(() => { fetchReport(); }, [fetchReport]);

  const defs = report?.buckets || [];
  const totals = report?.totals || { balance: 0, buckets: {}, percents: {}, invoice_count: 0, client_count: 0 };
  const openClient = useMemo(
    () => (report?.clients || []).find(c => Number(c.id) === Number(openClientId)) || null,
    [report, openClientId]
  );

  const fileStamp = `${report?.as_of || asOf}${basis === 'due' ? '-echeance' : ''}`;

  const withBusy = async (key, fn) => {
    setBusy(key);
    setNotice(null);
    setError(null);
    try {
      await fn();
    } catch (e) {
      console.error('Erreur export âge des comptes:', e);
      setError(`Erreur lors de l'export: ${e.message || e}`);
    } finally {
      setBusy(null);
    }
  };

  const pdfSummary = () => withBusy('pdf-summary', async () => {
    const logo = await loadLogoBase64Client().catch(() => null);
    buildAgingSummaryDoc(report, logo).save(`Age-des-comptes_${fileStamp}.pdf`);
    setNotice('PDF du sommaire téléchargé');
  });

  const pdfAllDetails = () => withBusy('pdf-details', async () => {
    const logo = await loadLogoBase64Client().catch(() => null);
    buildAgingDetailDoc(report, logo, { withSummary: true }).save(`Age-des-comptes-details_${fileStamp}.pdf`);
    setNotice(`PDF des détails téléchargé (sommaire en 1re page, puis ${report.clients.length} client${report.clients.length > 1 ? 's' : ''}, une page par client)`);
  });

  const pdfOneClient = (c) => withBusy(`pdf-${c.id}`, async () => {
    const logo = await loadLogoBase64Client().catch(() => null);
    buildAgingDetailDoc(report, logo, { clientIds: [c.id] }).save(`Age-des-comptes_${safeName(c.name)}_${fileStamp}.pdf`);
    setNotice(`PDF de ${c.name} téléchargé`);
  });

  const csvSummary = () => withBusy('csv-summary', async () => {
    downloadBlob(`Age-des-comptes_${fileStamp}.csv`, summaryCsv(report), 'text/csv;charset=utf-8');
    setNotice('CSV du sommaire téléchargé');
  });

  const csvDetails = () => withBusy('csv-details', async () => {
    downloadBlob(`Age-des-comptes-details_${fileStamp}.csv`, detailCsv(report), 'text/csv;charset=utf-8');
    setNotice('CSV du détail téléchargé');
  });

  const hasData = !!report && report.clients.length > 0;

  const btn = 'min-h-[44px] sm:min-h-0 px-3 py-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-all disabled:opacity-50 disabled:cursor-not-allowed';
  const btnGray = `${btn} bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600`;
  const btnGreen = `${btn} bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm`;

  return (
    <div>
      {/* Barre: date, base, actualiser */}
      <div className="p-4 border-b dark:border-gray-700 space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[180px] sm:flex-none">
            <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">Date du rapport</label>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={asOf}
                max={todayQuebec()}
                onChange={(e) => setAsOf(e.target.value)}
                className="min-h-[44px] flex-1 sm:flex-none px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
              />
            </div>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setAsOf(endOfLastMonth())} className={btnGray} title="Dernier jour du mois précédent">
              <Calendar className="w-3.5 h-3.5" /> Fin du mois dernier
            </button>
            <button type="button" onClick={() => setAsOf(todayQuebec())} className={btnGray}>
              Aujourd'hui
            </button>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">Âge calculé depuis</label>
            <div className="inline-flex rounded-lg overflow-hidden border border-gray-300 dark:border-gray-600" role="group" aria-label="Base des tranches">
              {['invoice', 'due'].map(b => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBasis(b)}
                  aria-pressed={basis === b}
                  className={`min-h-[44px] sm:min-h-0 px-3 py-2 text-xs font-medium transition-all ${
                    basis === b
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700'
                  }`}
                >
                  {BASIS_LABELS[b]}
                </button>
              ))}
            </div>
          </div>
          <button type="button" onClick={fetchReport} disabled={loading} className={btnGray}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Actualiser
          </button>
        </div>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {basis === 'due'
            ? 'Tranches selon les jours de retard depuis l\'échéance (Courant = non échu), comme l\'état de compte.'
            : 'Tranches selon les jours depuis la date de facture, comme le rapport Acomba: Courant 0-30 j · 30 jours = 31-60 j · 60 jours = 61-90 j · 90 jours = 91 j et plus.'}
          {' '}Solde = total − paiements reçus au plus tard à la date du rapport.
        </p>
      </div>

      {error && (
        <div className="m-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-3 text-sm text-red-700 dark:text-red-400 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" /> {error}
        </div>
      )}
      {notice && (
        <div className="m-4 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 rounded-lg p-3 text-sm text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {loading && !report ? (
        <div className="p-8 text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600 mx-auto"></div>
          <p className="mt-3 text-gray-600 dark:text-gray-400">Calcul du rapport...</p>
        </div>
      ) : !report ? null : openClient ? (
        <ClientDetail
          client={openClient}
          report={report}
          defs={defs}
          busy={busy}
          onBack={() => setOpenClientId(null)}
          onPdf={() => pdfOneClient(openClient)}
        />
      ) : (
        <>
          {/* Bandeau résumé */}
          <div className={`px-4 py-3 border-b dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 ${loading ? 'opacity-60' : ''}`}>
            <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 text-sm">
              <span className="text-gray-600 dark:text-gray-400">
                Au <strong className="text-gray-900 dark:text-gray-100">{fmtDate(report.as_of)}</strong>
              </span>
              <span className="text-gray-600 dark:text-gray-400">
                <strong className="text-gray-900 dark:text-gray-100">{totals.client_count}</strong> client{totals.client_count > 1 ? 's' : ''} ·{' '}
                <strong className="text-gray-900 dark:text-gray-100">{totals.invoice_count}</strong> facture{totals.invoice_count > 1 ? 's' : ''}
                {totals.credit_count > 0 && <> (dont {totals.credit_count} crédit{totals.credit_count > 1 ? 's' : ''})</>}
              </span>
              <span className="text-gray-600 dark:text-gray-400">
                Montant dû: <strong className={`text-base ${balanceClass(totals.balance)}`}>{fmtCurrency(totals.balance)}</strong>
              </span>
            </div>
            <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2">
              {defs.map(b => (
                <div key={b.key} className="rounded-lg bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 px-3 py-2">
                  <div className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-gray-400">{b.label} <span className="normal-case">({b.range})</span></div>
                  <div className={`font-semibold ${amountClass(totals.buckets[b.key])}`}>{fmtCurrency(totals.buckets[b.key])}</div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">{fmtPct(totals.percents[b.key])}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Exports */}
          <div className="px-4 py-3 border-b dark:border-gray-700 flex flex-wrap gap-2">
            <button type="button" onClick={pdfSummary} disabled={!hasData || !!busy} className={btnGreen}>
              {busy === 'pdf-summary' ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />} Imprimer / PDF sommaire
            </button>
            <button type="button" onClick={pdfAllDetails} disabled={!hasData || !!busy} className={btnGreen}>
              {busy === 'pdf-details' ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />} Imprimer tous les détails
            </button>
            <button type="button" onClick={csvSummary} disabled={!hasData || !!busy} className={btnGray}>
              <Table2 className="w-3.5 h-3.5" /> CSV sommaire
            </button>
            <button type="button" onClick={csvDetails} disabled={!hasData || !!busy} className={btnGray}>
              <Download className="w-3.5 h-3.5" /> CSV détail
            </button>
          </div>

          {!hasData ? (
            <div className="p-8 text-center">
              <Users className="w-12 h-12 text-gray-300 dark:text-gray-600 mx-auto mb-3" />
              <p className="text-gray-600 dark:text-gray-400">Aucune facture ouverte au {fmtDate(report.as_of)}</p>
            </div>
          ) : (
            <>
              {/* Tablette / cellulaire: cartes */}
              <div className={`lg:hidden ${loading ? 'opacity-60' : ''}`}>
                {report.clients.map(c => (
                  <div
                    key={c.id}
                    onClick={rowClick(() => setOpenClientId(c.id))}
                    className={`p-3 border-b dark:border-b-gray-700 last:border-b-0 hover:bg-emerald-50 dark:hover:bg-emerald-900/10 ${ROW_CLICK_CLASS}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-medium text-gray-900 dark:text-gray-100 truncate">{c.name}</div>
                        {c.members.length > 1 && (
                          <div className="text-xs text-sky-700 dark:text-sky-300">Regroupe: {c.members.join(' + ')}</div>
                        )}
                        <div className="text-xs text-gray-500 dark:text-gray-400">{c.invoice_count} facture{c.invoice_count > 1 ? 's' : ''}</div>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className={`font-bold ${balanceClass(c.balance)}`}>{fmtCurrency(c.balance)}</span>
                        <ChevronRight className="w-4 h-4 text-gray-400" />
                      </div>
                    </div>
                    <div className="mt-2 grid grid-cols-2 sm:grid-cols-5 gap-x-3 gap-y-1 text-xs">
                      {defs.map(b => (
                        <div key={b.key} className="flex justify-between sm:block">
                          <span className="text-gray-500 dark:text-gray-400">{b.short}</span>
                          <span className={`sm:block font-medium ${amountClass(c.buckets[b.key])}`}>{fmtCurrency(c.buckets[b.key])}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
                <div className="p-3 bg-gray-50 dark:bg-gray-800/60 text-sm">
                  <div className="flex justify-between font-bold text-gray-900 dark:text-gray-100">
                    <span>TOTAUX ({totals.invoice_count} fact.)</span>
                    <span>{fmtCurrency(totals.balance)}</span>
                  </div>
                </div>
              </div>

              {/* Desktop: tableau */}
              <div className={`hidden lg:block overflow-x-auto ${loading ? 'opacity-60' : ''}`}>
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 dark:bg-gray-800/60 text-xs uppercase text-gray-600 dark:text-gray-400">
                    <tr>
                      <th className="px-4 py-2.5 text-left">Client</th>
                      <th className="px-3 py-2.5 text-center">Factures</th>
                      <th className="px-3 py-2.5 text-right">Montant dû</th>
                      {defs.map(b => (
                        <th key={b.key} className="px-3 py-2.5 text-right" title={b.range}>{b.label}</th>
                      ))}
                      <th className="w-8"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.clients.map(c => (
                      <tr
                        key={c.id}
                        onClick={rowClick(() => setOpenClientId(c.id))}
                        className={`border-t dark:border-gray-700 hover:bg-emerald-50 dark:hover:bg-emerald-900/10 ${ROW_CLICK_CLASS}`}
                      >
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-gray-900 dark:text-gray-100">{c.name}</div>
                          {c.members.length > 1 && (
                            <div className="text-xs text-sky-700 dark:text-sky-300">Regroupe: {c.members.join(' + ')}</div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-center text-gray-700 dark:text-gray-300">{c.invoice_count}</td>
                        <td className={`px-3 py-2.5 text-right font-semibold tabular-nums ${balanceClass(c.balance)}`}>{fmtCurrency(c.balance)}</td>
                        {defs.map(b => (
                          <td key={b.key} className={`px-3 py-2.5 text-right tabular-nums ${amountClass(c.buckets[b.key])}`}>
                            {fmtCurrency(c.buckets[b.key])}
                          </td>
                        ))}
                        <td className="px-2 text-gray-400"><ChevronRight className="w-4 h-4" /></td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-gray-50 dark:bg-gray-800/60 font-bold text-gray-900 dark:text-gray-100">
                    <tr className="border-t-2 border-gray-300 dark:border-gray-600">
                      <td className="px-4 py-2.5">TOTAUX</td>
                      <td className="px-3 py-2.5 text-center">{totals.invoice_count}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{fmtCurrency(totals.balance)}</td>
                      {defs.map(b => (
                        <td key={b.key} className="px-3 py-2.5 text-right tabular-nums">{fmtCurrency(totals.buckets[b.key])}</td>
                      ))}
                      <td></td>
                    </tr>
                    <tr className="text-xs font-medium text-gray-600 dark:text-gray-400">
                      <td className="px-4 py-2">%</td>
                      <td></td>
                      <td className="px-3 py-2 text-right tabular-nums">{fmtPct(100)}</td>
                      {defs.map(b => (
                        <td key={b.key} className="px-3 py-2 text-right tabular-nums">{fmtPct(totals.percents[b.key])}</td>
                      ))}
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

/** Détail d'un client payeur: une ligne par facture ouverte + tranches. */
function ClientDetail({ client: c, report, defs, busy, onBack, onPdf }) {
  const labelOf = Object.fromEntries(defs.map(b => [b.key, b.label]));
  const sumTotal = c.invoices.reduce((s, i) => s + (Number(i.total) || 0), 0);
  const sumPaid = c.invoices.reduce((s, i) => s + (Number(i.paid) || 0), 0);
  const showFiche = c.members.length > 1;

  return (
    <div>
      {/* Cellulaire: « Sommaire » + « PDF » sur une ligne, le bloc client en pleine largeur dessous;
          ≥ 640 px: Sommaire · client (flex-1) · PDF sur une seule ligne */}
      <div className="p-4 border-b dark:border-gray-700 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] sm:min-h-0 px-3 py-2 rounded-lg text-xs font-medium bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600 inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Sommaire
        </button>
        <div className="w-full order-last sm:order-none sm:w-auto sm:flex-1 min-w-0">
          <div className="font-semibold text-gray-900 dark:text-gray-100 truncate">{c.name}</div>
          <div className="text-xs text-gray-500 dark:text-gray-400">
            {c.company ? `${c.company} · ` : ''}{c.address || 'Adresse non renseignée'}
            {showFiche && <> · Fiches: {c.members.join(', ')}</>}
          </div>
          <div className="text-xs text-gray-500 dark:text-gray-400">
            Au {fmtDate(report.as_of)} · {c.invoice_count} facture{c.invoice_count > 1 ? 's' : ''} · Montant dû:{' '}
            <strong className={balanceClass(c.balance)}>{fmtCurrency(c.balance)}</strong>
          </div>
        </div>
        <button
          type="button"
          onClick={onPdf}
          disabled={!!busy}
          className="ml-auto sm:ml-0 min-h-[44px] sm:min-h-0 px-3 py-2 rounded-lg text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          {busy === `pdf-${c.id}` ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />} Imprimer / PDF
        </button>
      </div>

      {/* Tablette / cellulaire */}
      <div className="lg:hidden">
        {c.invoices.map(inv => (
          <div key={inv.id} className="p-3 border-b dark:border-b-gray-700 text-sm">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="font-medium text-gray-900 dark:text-gray-100">N° {inv.invoice_number}</span>
                {inv.source_number && <span className="text-gray-500 dark:text-gray-400"> · {inv.source_number}</span>}
                {inv.is_credit && <span className="ml-2 px-1.5 py-0.5 rounded text-[11px] bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300">Crédit</span>}
              </div>
              <span className={`font-bold ${balanceClass(inv.balance)}`}>{fmtCurrency(inv.balance)}</span>
            </div>
            <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              {fmtDate(inv.invoice_date)} · éch. {inv.is_credit ? '-' : fmtDate(inv.due_date)}
              {inv.client_label && <> · {inv.client_label}</>}
            </div>
            <div className="text-xs text-gray-600 dark:text-gray-300 mt-0.5">
              Montant {fmtCurrency(inv.total)} · payé {fmtCurrency(inv.paid)} · <strong>{inv.days} j</strong> · {labelOf[inv.bucket]}
            </div>
          </div>
        ))}
        <div className="p-3 bg-gray-50 dark:bg-gray-800/60 text-sm font-bold text-gray-900 dark:text-gray-100 flex justify-between">
          <span>TOTAUX</span><span>{fmtCurrency(c.balance)}</span>
        </div>
      </div>

      {/* Desktop */}
      <div className="hidden lg:block overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 dark:bg-gray-800/60 text-xs uppercase text-gray-600 dark:text-gray-400">
            <tr>
              <th className="px-4 py-2.5 text-left">Date</th>
              <th className="px-3 py-2.5 text-left">Numéro</th>
              <th className="px-3 py-2.5 text-left">Réf.</th>
              {showFiche && <th className="px-3 py-2.5 text-left">Fiche</th>}
              <th className="px-3 py-2.5 text-left">Échéance</th>
              <th className="px-3 py-2.5 text-right">Montant</th>
              <th className="px-3 py-2.5 text-right">Payé</th>
              <th className="px-3 py-2.5 text-right">Solde</th>
              <th className="px-3 py-2.5 text-center">Jours</th>
              <th className="px-3 py-2.5 text-left">Tranche</th>
            </tr>
          </thead>
          <tbody>
            {c.invoices.map(inv => (
              <tr key={inv.id} className="border-t dark:border-gray-700">
                <td className="px-4 py-2 text-gray-700 dark:text-gray-300">{fmtDate(inv.invoice_date)}</td>
                <td className="px-3 py-2 font-medium text-gray-900 dark:text-gray-100">{inv.invoice_number}</td>
                <td className="px-3 py-2 text-gray-600 dark:text-gray-400">{inv.source_number || '-'}</td>
                {showFiche && <td className="px-3 py-2 text-gray-600 dark:text-gray-400">{inv.client_label || '-'}</td>}
                <td className="px-3 py-2 text-gray-700 dark:text-gray-300">{inv.is_credit ? '-' : fmtDate(inv.due_date)}</td>
                <td className="px-3 py-2 text-right tabular-nums text-gray-700 dark:text-gray-300">{fmtCurrency(inv.total)}</td>
                <td className="px-3 py-2 text-right tabular-nums text-gray-700 dark:text-gray-300">{fmtCurrency(inv.paid)}</td>
                <td className={`px-3 py-2 text-right tabular-nums font-semibold ${balanceClass(inv.balance)}`}>{fmtCurrency(inv.balance)}</td>
                <td className="px-3 py-2 text-center text-gray-700 dark:text-gray-300">{inv.days}</td>
                <td className="px-3 py-2 text-gray-700 dark:text-gray-300">
                  {inv.is_credit && <span className="mr-1 px-1.5 py-0.5 rounded text-[11px] bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300">Crédit</span>}
                  {labelOf[inv.bucket]}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-gray-50 dark:bg-gray-800/60 font-bold text-gray-900 dark:text-gray-100">
            <tr className="border-t-2 border-gray-300 dark:border-gray-600">
              <td className="px-4 py-2.5" colSpan={showFiche ? 5 : 4}>TOTAUX</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{fmtCurrency(sumTotal)}</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{fmtCurrency(sumPaid)}</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{fmtCurrency(c.balance)}</td>
              <td colSpan={2}></td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Tranches du client */}
      <div className="p-4 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2">
        {defs.map(b => (
          <div key={b.key} className="rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 px-3 py-2">
            <div className="text-[11px] uppercase tracking-wide text-gray-500 dark:text-gray-400">{b.label} <span className="normal-case">({b.range})</span></div>
            <div className={`font-semibold ${amountClass(c.buckets[b.key])}`}>{fmtCurrency(c.buckets[b.key])}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
