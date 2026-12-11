/**
 * @file components/adjust-list/AdjustListManager.js
 * @description Onglet « À Ajuster » de la page Inventaire: les produits marqués sur le terrain
 *              (bouton « À ajuster » dans BT/BL, Soumissions, AF, Inventaire) dont la quantité
 *              en inventaire est à corriger.
 *              - Une ligne par produit: code, description, provenance (N° cliquable → panneau
 *                latéral), « En main » actuel (relu à chaque chargement), champ « Compté »
 *                pré-rempli avec le stock (auto-sélection au focus, clavier numérique),
 *                écart calculé en direct (+3 vert / −2 rouge / = gris), « Appliquer », poubelle.
 *              - « Appliquer tout »: confirmation avec résumé (n à ajuster, n inchangés) puis
 *                POST /api/items-to-adjust/apply en une fois. Quantité seulement, jamais les prix.
 *              - Après application: stock mis à jour + mouvement 'adjustment' (serveur), la ligne
 *                disparaît; message récapitulatif (9 → 12, +3). Écart nul = ligne retirée sans
 *                mouvement. Une ligne en erreur reste et affiche la raison.
 *              - Poubelle = retirer SANS ajuster (fausse alerte), avec confirmation.
 *              - Décimale sur une unité comptée (UN, Bte…): confirmation, jamais un refus
 *                (lib/utils/quantity.js). Calculs: lib/utils/adjustList.js (pur, testé).
 *              - Mobile/tablette: 44 px, cartes empilées; desktop: tableau.
 * @version 1.0.0
 * @date 2026-12-11
 * @changelog
 *   1.0.0 - Version initiale (liste « À Ajuster »)
 */

'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Scale, Trash2, Check, Loader2, RefreshCw, AlertCircle, CheckCircle2, X, Info } from 'lucide-react';
import ReferenceLink from '../SplitView/ReferenceLink';
import { computeAdjustment, parseCountedQuantity, summarizeAdjustments, formatQty, sourceLabel } from '../../lib/utils/adjustList';
import { confirmQuantity, quantityStep } from '../../lib/utils/quantity';
import { ADJUST_LIST_EVENT, notifyAdjustListChanged } from './AddToAdjustButton';

function formatQcDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('fr-CA', { timeZone: 'America/Toronto', day: '2-digit', month: 'short' });
  } catch {
    return '';
  }
}

/** Lien vers le document source (panneau latéral) ou texte simple. */
function SourceBadge({ item }) {
  const label = sourceLabel(item.source_type, item.source_number);
  const number = item.source_number;
  let type = null;
  let data = null;
  if (number) {
    if (item.source_type === 'work_order') { type = 'work-order'; data = { btNumber: number }; }
    else if (item.source_type === 'delivery_note') { type = 'delivery-note'; data = { blNumber: number }; }
    else if (item.source_type === 'submission') { type = 'soumission'; data = { submissionNumber: number }; }
    else if (item.source_type === 'supplier_purchase' && item.source_id) { type = 'supplier-purchase'; data = { purchaseId: item.source_id }; }
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs text-gray-600 dark:text-gray-400 flex-wrap">
      {type ? <ReferenceLink type={type} label={label} data={data} variant="orange" /> : <span>{label}</span>}
      {item.client_name && <span className="truncate max-w-[160px]">· {item.client_name}</span>}
      <span>· {formatQcDate(item.created_at)}</span>
    </span>
  );
}

/** Pastille d'écart: +3 (vert), −2 (rouge), = (gris). */
function DeltaBadge({ delta, unit }) {
  if (!Number.isFinite(delta)) return <span className="text-xs text-gray-400">—</span>;
  if (delta === 0) {
    return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300">= inchangé</span>;
  }
  const positive = delta > 0;
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold whitespace-nowrap ${
        positive
          ? 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-300'
          : 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300'
      }`}
    >
      {positive ? '+' : '−'}{formatQty(Math.abs(delta))} {unit || ''}
    </span>
  );
}

/**
 * Props:
 *  - onCountChange: callback(nombre d'articles en attente) → pastille de l'onglet
 */
export default function AdjustListManager({ onCountChange }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [counted, setCounted] = useState({});      // id → texte tapé
  const [busyIds, setBusyIds] = useState(new Set());
  const [applyingAll, setApplyingAll] = useState(false);
  const [report, setReport] = useState(null);       // { type: 'success'|'error'|'mixed', lines: [], errors: [] }
  const [rowErrors, setRowErrors] = useState({});   // id → message
  const skipNextEvent = useRef(false);

  // --- Chargement ---
  const loadItems = useCallback(async ({ keepInputs = true } = {}) => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await fetch('/api/items-to-adjust');
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Erreur de chargement');
      const data = json.data || [];
      setItems(data);
      // Champ « Compté » pré-rempli avec le stock actuel (garde ce qui a déjà été tapé)
      setCounted((prev) => {
        const next = {};
        for (const it of data) {
          const stock = it.inv_stock_qty != null ? formatQty(it.inv_stock_qty).replace(',', '.') : '';
          next[it.id] = keepInputs && prev[it.id] !== undefined ? prev[it.id] : stock;
        }
        return next;
      });
    } catch (err) {
      console.error('Erreur chargement liste à ajuster:', err);
      setLoadError(err.message || 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadItems({ keepInputs: false });
  }, [loadItems]);

  // Un article ajouté depuis un autre écran du même navigateur (onglet ouvert à côté)
  useEffect(() => {
    const handler = () => {
      if (skipNextEvent.current) { skipNextEvent.current = false; return; }
      loadItems();
    };
    window.addEventListener(ADJUST_LIST_EVENT, handler);
    return () => window.removeEventListener(ADJUST_LIST_EVENT, handler);
  }, [loadItems]);

  useEffect(() => {
    if (typeof onCountChange === 'function') onCountChange(items.length);
  }, [items, onCountChange]);

  // --- Écarts calculés en direct ---
  const adjustments = useMemo(() => {
    const map = {};
    for (const it of items) {
      const parsed = parseCountedQuantity(counted[it.id]);
      map[it.id] = {
        parsed,
        valid: Number.isFinite(parsed),
        ...computeAdjustment(it.inv_stock_qty ?? 0, parsed),
      };
    }
    return map;
  }, [items, counted]);

  const summary = useMemo(
    () => summarizeAdjustments(items.filter((it) => it.product_found).map((it) => ({ current: it.inv_stock_qty ?? 0, counted: adjustments[it.id]?.parsed }))),
    [items, adjustments]
  );

  const changedCount = summary.changed;
  const invalidCount = items.filter((it) => !adjustments[it.id]?.valid).length;

  // --- Application ---
  const applyRows = useCallback(
    async (rows) => {
      const payload = rows.map((it) => ({ id: it.id, counted_quantity: adjustments[it.id].parsed }));
      const res = await fetch('/api/items-to-adjust/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: payload }),
      });
      const json = await res.json();
      if (!res.ok && !json.results) throw new Error(json.error || 'Erreur serveur');

      const results = json.results || [];
      const lines = [];
      const errors = {};
      for (const r of results) {
        if (r.status === 'adjusted') {
          lines.push(`${r.product_code}: ${formatQty(r.previous)} → ${formatQty(r.target)} (${r.delta > 0 ? '+' : '−'}${formatQty(Math.abs(r.delta))}${r.unit ? ` ${r.unit}` : ''})${r.movement_saved ? '' : ' — mouvement NON enregistré'}`);
        } else if (r.status === 'unchanged') {
          lines.push(`${r.product_code}: ${formatQty(r.previous)} — déjà juste, retiré de la liste`);
        } else {
          errors[r.id] = r.error || 'Erreur';
        }
      }
      setRowErrors((prev) => ({ ...prev, ...errors }));
      setReport({
        type: Object.keys(errors).length === 0 ? 'success' : lines.length > 0 ? 'mixed' : 'error',
        lines,
        errors: results.filter((r) => r.status === 'error').map((r) => `${r.product_code || '?'}: ${r.error}`),
      });

      // Rafraîchir (la pastille de navigation écoute le même événement)
      skipNextEvent.current = true;
      notifyAdjustListChanged();
      await loadItems();
    },
    [adjustments, loadItems]
  );

  const applyOne = async (item) => {
    const adj = adjustments[item.id];
    if (!adj?.valid) {
      setRowErrors((prev) => ({ ...prev, [item.id]: 'Entrez la quantité comptée (nombre ≥ 0).' }));
      return;
    }
    if (!confirmQuantity(adj.parsed, item.inv_unit)) return;
    if (adj.delta !== 0) {
      const ok = window.confirm(
        `${item.product_code} — ${item.inv_description || ''}\n\nEn main: ${formatQty(adj.current)} → Compté: ${formatQty(adj.target)} (${adj.delta > 0 ? '+' : '−'}${formatQty(Math.abs(adj.delta))} ${item.inv_unit || ''})\n\nMettre l'inventaire à jour ?`
      );
      if (!ok) return;
    }
    setRowErrors((prev) => { const n = { ...prev }; delete n[item.id]; return n; });
    setBusyIds((prev) => new Set(prev).add(item.id));
    try {
      await applyRows([item]);
    } catch (err) {
      setRowErrors((prev) => ({ ...prev, [item.id]: err.message }));
    } finally {
      setBusyIds((prev) => { const n = new Set(prev); n.delete(item.id); return n; });
    }
  };

  const applyAll = async () => {
    const rows = items.filter((it) => it.product_found && adjustments[it.id]?.valid);
    if (rows.length === 0) return;
    const skipped = items.length - rows.length;
    for (const it of rows) {
      if (!confirmQuantity(adjustments[it.id].parsed, it.inv_unit)) return;
    }
    const s = summarizeAdjustments(rows.map((it) => ({ current: it.inv_stock_qty ?? 0, counted: adjustments[it.id].parsed })));
    const msg = [
      `Appliquer ${rows.length} article(s) ?`,
      '',
      `• ${s.changed} à ajuster (${s.increases} en plus, ${s.decreases} en moins)`,
      `• ${s.unchanged} déjà juste(s) (retirés de la liste, aucun mouvement)`,
      skipped > 0 ? `• ${skipped} ignoré(s): quantité manquante ou produit introuvable` : null,
      '',
      'Le stock « En main » est mis à jour et un mouvement d\'inventaire est enregistré pour chaque écart.',
    ].filter((l) => l !== null).join('\n');
    if (!window.confirm(msg)) return;

    setApplyingAll(true);
    setRowErrors({});
    try {
      await applyRows(rows);
    } catch (err) {
      setReport({ type: 'error', lines: [], errors: [err.message] });
    } finally {
      setApplyingAll(false);
    }
  };

  const removeOne = async (item) => {
    if (!window.confirm(`Retirer ${item.product_code} de la liste SANS ajuster l'inventaire ?`)) return;
    setBusyIds((prev) => new Set(prev).add(item.id));
    try {
      const res = await fetch(`/api/items-to-adjust/${item.id}`, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Erreur');
      skipNextEvent.current = true;
      notifyAdjustListChanged();
      await loadItems();
    } catch (err) {
      setRowErrors((prev) => ({ ...prev, [item.id]: err.message }));
    } finally {
      setBusyIds((prev) => { const n = new Set(prev); n.delete(item.id); return n; });
    }
  };

  const handleKeyDown = (e, item) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      applyOne(item);
    }
  };

  const inputClass = (item) => {
    const adj = adjustments[item.id];
    const base = 'w-24 sm:w-28 text-center text-base font-semibold rounded-lg border px-2 focus:ring-2 focus:ring-teal-500 focus:border-teal-500 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100';
    if (!adj?.valid) return `${base} border-red-400 dark:border-red-500`;
    if (adj.delta !== 0) return `${base} border-teal-500 dark:border-teal-400 bg-teal-50 dark:bg-teal-900/20`;
    return `${base} border-gray-300 dark:border-gray-600`;
  };

  return (
    <div className="space-y-3">
      {/* En-tête */}
      <div className="bg-gradient-to-r from-teal-600 via-cyan-600 to-sky-600 rounded-lg shadow-lg p-3 text-white">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-xl font-bold flex items-center gap-2">
              <Scale className="w-6 h-6" />
              À Ajuster
              {items.length > 0 && (
                <span className="inline-flex items-center justify-center min-w-[24px] h-6 px-2 rounded-full text-sm font-bold bg-white/25">
                  {items.length}
                </span>
              )}
            </h2>
            <p className="text-white/90 text-sm mt-1">
              Tapez la quantité comptée, l'écart est calculé. Quantités seulement, jamais les prix.
            </p>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => loadItems()}
              disabled={loading}
              title="Actualiser (relire le stock)"
              style={{ minHeight: '44px', minWidth: '44px' }}
              className="inline-flex items-center justify-center gap-1 px-3 rounded-lg bg-white/20 hover:bg-white/30 disabled:opacity-60 text-sm font-medium"
            >
              <RefreshCw className={`w-5 h-5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Actualiser</span>
            </button>
            <button
              type="button"
              onClick={applyAll}
              disabled={applyingAll || loading || items.length === 0 || invalidCount === items.length}
              style={{ minHeight: '44px' }}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 rounded-lg bg-white text-teal-700 hover:bg-teal-50 font-semibold shadow disabled:opacity-60 whitespace-nowrap"
            >
              {applyingAll ? <Loader2 className="w-5 h-5 animate-spin" /> : <Check className="w-5 h-5" />}
              Appliquer tout
              {items.length > 0 && (
                <span className="text-xs font-normal whitespace-normal text-left">
                  ({changedCount} à ajuster{summary.unchanged > 0 ? `, ${summary.unchanged} inchangé${summary.unchanged > 1 ? 's' : ''}` : ''})
                </span>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Rapport après application */}
      {report && (
        <div
          className={`rounded-lg border p-3 text-sm flex gap-2 ${
            report.type === 'success'
              ? 'bg-green-50 dark:bg-green-900/20 border-green-300 dark:border-green-700 text-green-800 dark:text-green-200'
              : report.type === 'mixed'
              ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200'
              : 'bg-red-50 dark:bg-red-900/20 border-red-300 dark:border-red-700 text-red-800 dark:text-red-200'
          }`}
        >
          {report.type === 'success' ? <CheckCircle2 className="w-5 h-5 flex-shrink-0 mt-0.5" /> : <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />}
          <div className="flex-1 min-w-0">
            <div className="font-semibold">
              {report.lines.length > 0 ? `Inventaire mis à jour (${report.lines.length})` : 'Aucun ajustement appliqué'}
            </div>
            {report.lines.length > 0 && (
              <ul className="mt-1 space-y-0.5 font-mono text-xs">
                {report.lines.map((l, i) => <li key={i}>{l}</li>)}
              </ul>
            )}
            {report.errors.length > 0 && (
              <ul className="mt-1 space-y-0.5 text-xs">
                {report.errors.map((l, i) => <li key={i}>⚠️ {l}</li>)}
              </ul>
            )}
          </div>
          <button type="button" onClick={() => setReport(null)} aria-label="Fermer" style={{ minHeight: '44px', minWidth: '44px' }} className="inline-flex items-center justify-center -m-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/10">
            <X className="w-5 h-5" />
          </button>
        </div>
      )}

      {loadError && (
        <div className="rounded-lg border border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-900/20 p-3 text-sm text-red-800 dark:text-red-200 flex gap-2">
          <AlertCircle className="w-5 h-5 flex-shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Liste */}
      <div className="bg-white dark:bg-gray-900 rounded-lg shadow border border-gray-200 dark:border-gray-700">
        {loading && items.length === 0 ? (
          <div className="p-8 text-center text-gray-500 dark:text-gray-400 flex items-center justify-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin" /> Chargement...
          </div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-gray-500 dark:text-gray-400">
            <Scale className="w-10 h-10 mx-auto mb-2 text-teal-500/70" />
            <p className="font-medium text-gray-700 dark:text-gray-200">Aucune quantité à ajuster</p>
            <p className="text-sm mt-2 max-w-md mx-auto flex items-start gap-2 text-left">
              <Info className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>
                Sur le terrain, quand une quantité « En main » est fausse, tapez le bouton
                <span className="inline-flex items-center gap-1 mx-1 px-1.5 py-0.5 rounded bg-teal-600 text-white text-xs font-medium"><Scale className="w-3 h-3" /> À ajuster</span>
                sur la ligne du produit (BT/BL, Soumission, Achat, Inventaire). Le produit apparaît ici: vous comptez, vous tapez, c'est corrigé.
              </span>
            </p>
          </div>
        ) : (
          <>
            {/* Tableau desktop */}
            <div className="hidden md:block overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-300 text-xs uppercase">
                  <tr>
                    <th className="text-left px-3 py-2">Produit</th>
                    <th className="text-left px-3 py-2">Noté depuis</th>
                    <th className="text-right px-3 py-2 whitespace-nowrap">En main</th>
                    <th className="text-center px-3 py-2">Compté</th>
                    <th className="text-left px-3 py-2">Écart</th>
                    <th className="text-right px-3 py-2">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                  {items.map((item) => {
                    const adj = adjustments[item.id];
                    const busy = busyIds.has(item.id) || applyingAll;
                    const rowChanged = adj?.valid && adj.delta !== 0;
                    return (
                      <tr key={item.id} className={rowChanged ? 'bg-teal-50/60 dark:bg-teal-900/10' : ''}>
                        <td className="px-3 py-2 align-top">
                          <div className="font-mono font-bold text-gray-900 dark:text-gray-100">{item.product_code}</div>
                          <div className="text-gray-700 dark:text-gray-300 max-w-md">{item.inv_description || item.description}</div>
                          {!item.product_found && (
                            <div className="text-xs text-red-600 dark:text-red-400 mt-0.5">Produit introuvable dans l'inventaire (fiche supprimée ou renommée)</div>
                          )}
                          {item.notes && <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">📝 {item.notes}</div>}
                          {rowErrors[item.id] && <div className="text-xs text-red-600 dark:text-red-400 mt-0.5">⚠️ {rowErrors[item.id]}</div>}
                        </td>
                        <td className="px-3 py-2 align-top"><SourceBadge item={item} /></td>
                        <td className="px-3 py-2 align-top text-right whitespace-nowrap">
                          <span className="text-lg font-semibold text-gray-900 dark:text-gray-100">{item.inv_stock_qty != null ? formatQty(item.inv_stock_qty) : '—'}</span>
                          <span className="ml-1 text-xs text-gray-500 dark:text-gray-400">{item.inv_unit}</span>
                        </td>
                        <td className="px-3 py-2 align-top text-center">
                          <input
                            type="text"
                            inputMode="decimal"
                            step={quantityStep(item.inv_unit)}
                            value={counted[item.id] ?? ''}
                            onChange={(e) => setCounted((prev) => ({ ...prev, [item.id]: e.target.value }))}
                            onFocus={(e) => e.target.select()}
                            onKeyDown={(e) => handleKeyDown(e, item)}
                            disabled={busy || !item.product_found}
                            autoCorrect="off"
                            autoCapitalize="off"
                            spellCheck={false}
                            aria-label={`Quantité comptée ${item.product_code}`}
                            style={{ minHeight: '44px' }}
                            className={inputClass(item)}
                          />
                        </td>
                        <td className="px-3 py-2 align-top"><div className="pt-2"><DeltaBadge delta={adj?.valid ? adj.delta : NaN} unit={item.inv_unit} /></div></td>
                        <td className="px-3 py-2 align-top">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => applyOne(item)}
                              disabled={busy || !item.product_found || !adj?.valid}
                              style={{ minHeight: '44px' }}
                              className="inline-flex items-center gap-1 px-3 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium disabled:opacity-50"
                            >
                              {busyIds.has(item.id) ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                              Appliquer
                            </button>
                            <button
                              type="button"
                              onClick={() => removeOne(item)}
                              disabled={busy}
                              title="Retirer de la liste sans ajuster"
                              aria-label="Retirer de la liste sans ajuster"
                              style={{ minHeight: '44px', minWidth: '44px' }}
                              className="inline-flex items-center justify-center rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 disabled:opacity-50"
                            >
                              <Trash2 className="w-5 h-5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Cartes mobile / tablette */}
            <div className="md:hidden divide-y divide-gray-200 dark:divide-gray-700">
              {items.map((item) => {
                const adj = adjustments[item.id];
                const busy = busyIds.has(item.id) || applyingAll;
                const rowChanged = adj?.valid && adj.delta !== 0;
                return (
                  <div key={item.id} className={`p-3 space-y-2 ${rowChanged ? 'bg-teal-50/60 dark:bg-teal-900/10' : ''}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="font-mono font-bold text-gray-900 dark:text-gray-100">{item.product_code}</div>
                        <div className="text-sm text-gray-700 dark:text-gray-300">{item.inv_description || item.description}</div>
                        <div className="mt-1"><SourceBadge item={item} /></div>
                        {!item.product_found && <div className="text-xs text-red-600 dark:text-red-400 mt-0.5">Produit introuvable dans l'inventaire</div>}
                        {item.notes && <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">📝 {item.notes}</div>}
                      </div>
                      <button
                        type="button"
                        onClick={() => removeOne(item)}
                        disabled={busy}
                        aria-label="Retirer de la liste sans ajuster"
                        style={{ minHeight: '44px', minWidth: '44px' }}
                        className="inline-flex items-center justify-center rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 disabled:opacity-50 flex-shrink-0"
                      >
                        <Trash2 className="w-5 h-5" />
                      </button>
                    </div>
                    <div className="flex items-center gap-3 flex-wrap">
                      <div className="text-sm">
                        <span className="text-gray-500 dark:text-gray-400">En main</span>{' '}
                        <span className="text-lg font-semibold text-gray-900 dark:text-gray-100">{item.inv_stock_qty != null ? formatQty(item.inv_stock_qty) : '—'}</span>
                        <span className="ml-1 text-xs text-gray-500 dark:text-gray-400">{item.inv_unit}</span>
                      </div>
                      <label className="flex items-center gap-2 text-sm">
                        <span className="text-gray-500 dark:text-gray-400">Compté</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          step={quantityStep(item.inv_unit)}
                          value={counted[item.id] ?? ''}
                          onChange={(e) => setCounted((prev) => ({ ...prev, [item.id]: e.target.value }))}
                          onFocus={(e) => e.target.select()}
                          onKeyDown={(e) => handleKeyDown(e, item)}
                          disabled={busy || !item.product_found}
                          autoCorrect="off"
                          autoCapitalize="off"
                          spellCheck={false}
                          aria-label={`Quantité comptée ${item.product_code}`}
                          style={{ minHeight: '44px' }}
                          className={inputClass(item)}
                        />
                      </label>
                      <DeltaBadge delta={adj?.valid ? adj.delta : NaN} unit={item.inv_unit} />
                      <button
                        type="button"
                        onClick={() => applyOne(item)}
                        disabled={busy || !item.product_found || !adj?.valid}
                        style={{ minHeight: '44px' }}
                        className="ml-auto inline-flex items-center gap-1 px-4 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold disabled:opacity-50"
                      >
                        {busyIds.has(item.id) ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                        Appliquer
                      </button>
                    </div>
                    {rowErrors[item.id] && <div className="text-xs text-red-600 dark:text-red-400">⚠️ {rowErrors[item.id]}</div>}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
