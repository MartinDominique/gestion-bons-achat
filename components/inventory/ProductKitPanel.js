/**
 * @file components/inventory/ProductKitPanel.js
 * @description Onglet « Composantes » de la fiche d'un produit assemblé (kit), dans l'Inventaire.
 *              - Liste des composantes (code, description, En main, coûtant, quantité PAR KIT
 *                modifiable (44 px, auto-sélection, clavier décimal), note, retrait avec confirmation)
 *              - « Ajouter une composante »: recherche tolérante (/api/products/search), quantité
 *                par kit, note → POST /api/product-kits (un kit ne peut pas contenir un kit)
 *              - Sommaire: coûtant calculé (somme qté × coûtant) comparé au coûtant de la fiche,
 *                bouton « Appliquer ce coûtant au kit » (POST /api/product-kits/apply-cost →
 *                « Hist. Prix »), quantité assemblable avec la composante qui limite
 *              - Rappel: le client ne voit jamais les composantes; elles sortent de l'inventaire
 *                à la place du kit (signature BT/BL, expédition, facture, Varia)
 * @version 1.0.0
 * @date 2026-12-15
 * @changelog
 *   1.0.0 - Version initiale (produits assemblés)
 */

'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Boxes, Loader2, Plus, Search, Trash2, X, AlertCircle, Check, Calculator } from 'lucide-react';
import { KIT_LABEL } from '../../lib/constants/productKit';
import { quantityStep, parseQuantity } from '../../lib/utils/quantity';

const formatCurrency = (amount) =>
  new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD' }).format(parseFloat(amount) || 0);
const formatQty = (n) => {
  const v = parseFloat(n) || 0;
  return Number.isInteger(v) ? String(v) : v.toLocaleString('fr-CA', { maximumFractionDigits: 4 });
};

/**
 * Props:
 *  - kitCode: code du produit assemblé (obligatoire)
 *  - kitDescription: description affichée
 *  - kitCostPrice: coûtant actuel de la fiche (pour la comparaison)
 *  - userId: créateur des lignes (métadonnée)
 *  - onKitChanged(summary): après tout changement (ajout, retrait, quantité, coûtant appliqué)
 */
export default function ProductKitPanel({ kitCode, kitDescription = '', kitCostPrice = null, userId = null, onKitChanged }) {
  const [summary, setSummary] = useState({ components: [], total_cost: 0, assemblable: null, limiting: null });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [warning, setWarning] = useState('');

  // Édition des quantités (texte tapé par ligne)
  const [qtyDrafts, setQtyDrafts] = useState({});
  const [savingId, setSavingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  // Ajout
  const [addOpen, setAddOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [chosen, setChosen] = useState(null);
  const [addQty, setAddQty] = useState('1');
  const [addNotes, setAddNotes] = useState('');
  const [adding, setAdding] = useState(false);

  const [applyingCost, setApplyingCost] = useState(false);
  const searchTimer = useRef(null);

  const applySummary = useCallback((data) => {
    setSummary({
      components: Array.isArray(data.components) ? data.components : [],
      total_cost: parseFloat(data.total_cost) || 0,
      assemblable: data.assemblable ?? null,
      limiting: data.limiting ?? null,
    });
    setWarning(data.warning || '');
    setQtyDrafts({});
    if (onKitChanged) onKitChanged(data);
  }, [onKitChanged]);

  const load = useCallback(async () => {
    if (!kitCode) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/product-kits?kit=${encodeURIComponent(kitCode)}`);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || `Erreur ${res.status}`);
      applySummary(data);
    } catch (e) {
      setError(e.message || 'Erreur de chargement des composantes');
    } finally {
      setLoading(false);
    }
  }, [kitCode, applySummary]);

  useEffect(() => { load(); }, [load]);

  // Recherche tolérante (300 ms)
  useEffect(() => {
    if (!addOpen) return;
    const term = searchTerm.trim();
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (term.length < 2) { setSearchResults([]); return; }
    searchTimer.current = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/products/search?search=${encodeURIComponent(term)}&limit=30`);
        const data = await res.json();
        const already = new Set(summary.components.map((c) => c.component_code.toUpperCase()));
        const list = (data.success ? data.data : []) || [];
        setSearchResults(
          list.filter((p) => p.product_id && p.product_id.toUpperCase() !== String(kitCode).toUpperCase() && !already.has(p.product_id.toUpperCase()))
        );
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => { if (searchTimer.current) clearTimeout(searchTimer.current); };
  }, [searchTerm, addOpen, kitCode, summary.components]);

  const flash = (msg) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(''), 3000);
  };

  const handleAdd = async () => {
    if (!chosen) return;
    const qty = parseQuantity(addQty, chosen.unit);
    if (!(qty > 0)) { setError('La quantité par kit doit être supérieure à 0.'); return; }
    setAdding(true);
    setError('');
    try {
      const res = await fetch('/api/product-kits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kit_code: kitCode, component_code: chosen.product_id, quantity: qty, notes: addNotes, user_id: userId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || `Erreur ${res.status}`);
      applySummary(data);
      flash(`${chosen.product_id} ajouté (× ${formatQty(qty)} par kit)`);
      setChosen(null); setSearchTerm(''); setSearchResults([]); setAddQty('1'); setAddNotes('');
      setAddOpen(false);
    } catch (e) {
      setError(e.message || 'Erreur lors de l\'ajout');
    } finally {
      setAdding(false);
    }
  };

  const saveQty = async (comp) => {
    const draft = qtyDrafts[comp.id];
    if (draft === undefined) return;
    const qty = parseQuantity(draft, comp.unit);
    if (!(qty > 0)) { setError('La quantité par kit doit être supérieure à 0.'); setQtyDrafts((d) => ({ ...d, [comp.id]: undefined })); return; }
    if (Math.abs(qty - comp.quantity) < 0.00001) { setQtyDrafts((d) => { const n = { ...d }; delete n[comp.id]; return n; }); return; }
    setSavingId(comp.id);
    setError('');
    try {
      const res = await fetch(`/api/product-kits/${comp.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quantity: qty }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || `Erreur ${res.status}`);
      applySummary(data);
      flash(`${comp.component_code}: ${formatQty(qty)} par kit`);
    } catch (e) {
      setError(e.message || 'Erreur lors de la modification');
    } finally {
      setSavingId(null);
    }
  };

  const remove = async (comp) => {
    if (!window.confirm(`Retirer « ${comp.component_code} » des composantes de ${kitCode} ?\n\nLe produit lui-même n'est pas touché.`)) return;
    setDeletingId(comp.id);
    setError('');
    try {
      const res = await fetch(`/api/product-kits/${comp.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || `Erreur ${res.status}`);
      applySummary(data);
      flash(`${comp.component_code} retiré`);
    } catch (e) {
      setError(e.message || 'Erreur lors du retrait');
    } finally {
      setDeletingId(null);
    }
  };

  const applyCost = async () => {
    const current = parseFloat(kitCostPrice) || 0;
    if (!window.confirm(`Remplacer le coûtant du kit ${kitCode}\n${formatCurrency(current)} → ${formatCurrency(summary.total_cost)} ?\n\nL'ancien coûtant passe dans « Hist. Prix ». Le vendant n'est pas touché.`)) return;
    setApplyingCost(true);
    setError('');
    try {
      const res = await fetch('/api/product-kits/apply-cost', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kit_code: kitCode }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || `Erreur ${res.status}`);
      applySummary({ ...data, cost_applied: true });
      flash(data.changed ? `Coûtant du kit: ${formatCurrency(data.cost_price)}` : 'Coûtant déjà à jour');
    } catch (e) {
      setError(e.message || 'Erreur lors de la mise à jour du coûtant');
    } finally {
      setApplyingCost(false);
    }
  };

  const currentCost = kitCostPrice != null && kitCostPrice !== '' ? parseFloat(kitCostPrice) || 0 : null;
  const costDiffers = currentCost != null && Math.abs(currentCost - summary.total_cost) >= 0.005;
  const missing = summary.components.filter((c) => !c.exists);

  return (
    <div className="space-y-4">
      {/* En-tête */}
      <div className="flex items-start gap-3 rounded-lg border border-cyan-200 dark:border-cyan-800 bg-cyan-50 dark:bg-cyan-950/40 p-3">
        <Boxes className="w-5 h-5 text-cyan-700 dark:text-cyan-300 flex-shrink-0 mt-0.5" />
        <div className="text-sm text-cyan-900 dark:text-cyan-100 min-w-0">
          <div className="font-medium">{KIT_LABEL} — <span className="font-mono">{kitCode}</span></div>
          {kitDescription && <div className="text-xs truncate">{kitDescription}</div>}
          <div className="text-xs text-cyan-800 dark:text-cyan-300 mt-1">
            Le client ne voit que le kit sur le BT, le BL et la facture. À la signature / expédition / facturation,
            ce sont les composantes ci-dessous qui sortent de l'inventaire (quantité du kit × quantité par kit).
          </div>
        </div>
      </div>

      {warning && (
        <div className="flex items-start gap-2 text-sm text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-700 rounded-lg p-3">
          <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <span>{warning}</span>
        </div>
      )}
      {error && (
        <div className="flex items-start gap-2 text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-700 rounded-lg p-3">
          <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <span className="flex-1">{error}</span>
          <button type="button" onClick={() => setError('')} className="min-h-[44px] min-w-[44px] -my-2 flex items-center justify-center" aria-label="Fermer"><X className="w-4 h-4" /></button>
        </div>
      )}
      {feedback && (
        <div className="flex items-center gap-2 text-sm text-green-700 dark:text-green-300 bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-700 rounded-lg p-3">
          <Check className="w-4 h-4" /> {feedback}
        </div>
      )}

      {/* Liste des composantes */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h4 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
            Composantes ({summary.components.length})
          </h4>
          <button
            type="button"
            onClick={() => { setAddOpen((o) => !o); setError(''); }}
            className="min-h-[44px] px-3 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white text-sm font-medium flex items-center gap-1"
          >
            {addOpen ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            {addOpen ? 'Fermer' : 'Ajouter une composante'}
          </button>
        </div>

        {addOpen && (
          <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-3 mb-3 space-y-3 bg-gray-50 dark:bg-gray-800/60">
            {!chosen ? (
              <>
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Chercher un produit de l'inventaire (code ou description)…"
                    autoFocus
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    className="w-full min-h-[44px] pl-9 pr-3 rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 text-sm"
                  />
                  {searching && <Loader2 className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-gray-400" />}
                </div>
                {searchTerm.trim().length >= 2 && (
                  <div className="max-h-64 overflow-y-auto divide-y divide-gray-200 dark:divide-gray-700 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900">
                    {searchResults.length === 0 && !searching && (
                      <div className="p-3 text-sm text-gray-500 dark:text-gray-400">Aucun produit trouvé</div>
                    )}
                    {searchResults.map((p) => (
                      <button
                        key={p.product_id}
                        type="button"
                        disabled={!!p.is_kit}
                        onClick={() => { setChosen(p); setAddQty('1'); }}
                        title={p.is_kit ? 'Un kit ne peut pas contenir un autre kit' : undefined}
                        className="w-full text-left p-3 min-h-[44px] hover:bg-cyan-50 dark:hover:bg-cyan-900/20 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-semibold text-blue-700 dark:text-blue-300">{p.product_id}</span>
                          {p.is_kit && <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-100 dark:bg-cyan-900/40 text-cyan-800 dark:text-cyan-200">Kit</span>}
                          <span className="text-xs text-gray-500 dark:text-gray-400">En main: {formatQty(p.stock_qty)} {p.unit || ''}</span>
                          <span className="text-xs text-gray-500 dark:text-gray-400">Coûtant: {formatCurrency(p.cost_price)}</span>
                        </div>
                        <div className="text-sm text-gray-800 dark:text-gray-200 truncate">{p.description}</div>
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono text-xs font-semibold text-blue-700 dark:text-blue-300">{chosen.product_id}</span>
                    <div className="text-sm text-gray-800 dark:text-gray-200 truncate">{chosen.description}</div>
                    <div className="text-xs text-gray-500 dark:text-gray-400">Coûtant: {formatCurrency(chosen.cost_price)} · En main: {formatQty(chosen.stock_qty)} {chosen.unit || ''}</div>
                  </div>
                  <button type="button" onClick={() => setChosen(null)} className="min-h-[44px] min-w-[44px] flex items-center justify-center text-gray-500" aria-label="Changer de produit"><X className="w-4 h-4" /></button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Quantité par kit ({chosen.unit || 'UN'})</label>
                    <input
                      type="number"
                      inputMode="decimal"
                      step={quantityStep(chosen.unit)}
                      min="0"
                      value={addQty}
                      onChange={(e) => setAddQty(e.target.value)}
                      onFocus={(e) => e.target.select()}
                      autoCorrect="off"
                      autoCapitalize="off"
                      spellCheck={false}
                      className="w-full min-h-[44px] rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 text-sm px-3"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Note (optionnel)</label>
                    <input
                      type="text"
                      value={addNotes}
                      onChange={(e) => setAddNotes(e.target.value)}
                      autoCorrect="on"
                      autoCapitalize="sentences"
                      spellCheck={true}
                      placeholder="ex. coupé à 30 cm"
                      className="w-full min-h-[44px] rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 text-sm px-3"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleAdd}
                  disabled={adding}
                  className="w-full min-h-[44px] rounded-lg bg-cyan-600 hover:bg-cyan-700 disabled:opacity-50 text-white text-sm font-medium flex items-center justify-center gap-2"
                >
                  {adding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                  Ajouter au kit
                </button>
              </div>
            )}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-8 text-gray-500 dark:text-gray-400">
            <Loader2 className="w-5 h-5 animate-spin mr-2" /> Chargement…
          </div>
        ) : summary.components.length === 0 ? (
          <div className="text-sm text-gray-500 dark:text-gray-400 border border-dashed border-gray-300 dark:border-gray-600 rounded-lg p-4 text-center">
            Aucune composante. Tant que la liste est vide, ce produit sort de l'inventaire comme un produit ordinaire.
          </div>
        ) : (
          <div className="divide-y divide-gray-200 dark:divide-gray-700 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
            {summary.components.map((c) => {
              const draft = qtyDrafts[c.id];
              const lineCost = c.quantity * (c.cost_price || 0);
              const possible = c.quantity > 0 ? Math.floor((c.stock_qty || 0) / c.quantity) : null;
              const isLimiting = summary.limiting === c.component_code;
              return (
                <div key={c.id} className={`p-3 flex items-start gap-3 ${!c.exists ? 'bg-red-50 dark:bg-red-900/20' : 'bg-white dark:bg-gray-900'}`}>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-semibold text-blue-700 dark:text-blue-300">{c.component_code}</span>
                      {!c.exists && <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300">Introuvable dans l'inventaire</span>}
                      {isLimiting && summary.assemblable != null && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-orange-100 dark:bg-orange-900/40 text-orange-700 dark:text-orange-300" title="Composante qui limite le nombre de kits assemblables">Limite</span>
                      )}
                    </div>
                    <div className="text-sm text-gray-800 dark:text-gray-200 truncate">{c.description || '—'}</div>
                    <div className="text-xs text-gray-500 dark:text-gray-400 flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5">
                      <span className={(c.stock_qty || 0) < c.quantity ? 'text-red-600 dark:text-red-400 font-medium' : ''}>En main: {formatQty(c.stock_qty)} {c.unit}</span>
                      <span>Coûtant: {formatCurrency(c.cost_price)}</span>
                      <span>Par kit: {formatCurrency(lineCost)}</span>
                      {possible != null && <span>→ {possible} kit{possible > 1 ? 's' : ''} possible{possible > 1 ? 's' : ''}</span>}
                    </div>
                    {c.notes && <div className="text-xs text-blue-600 dark:text-blue-400 mt-0.5">📝 {c.notes}</div>}
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <div className="text-right">
                      <label className="block text-[10px] uppercase tracking-wide text-gray-400">Qté / kit</label>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          inputMode="decimal"
                          step={quantityStep(c.unit)}
                          min="0"
                          value={draft !== undefined ? draft : formatQty(c.quantity).replace(',', '.')}
                          onChange={(e) => setQtyDrafts((d) => ({ ...d, [c.id]: e.target.value }))}
                          onBlur={() => saveQty(c)}
                          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                          onFocus={(e) => e.target.select()}
                          disabled={savingId === c.id}
                          autoCorrect="off"
                          autoCapitalize="off"
                          spellCheck={false}
                          className="w-20 min-h-[44px] text-right rounded-lg border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 text-sm px-2"
                        />
                        {savingId === c.id && <Loader2 className="w-4 h-4 animate-spin text-gray-400" />}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => remove(c)}
                      disabled={deletingId === c.id}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 disabled:opacity-50"
                      title="Retirer cette composante du kit"
                      aria-label="Retirer"
                    >
                      {deletingId === c.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Sommaire */}
      {summary.components.length > 0 && (
        <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-3 space-y-2 bg-gray-50 dark:bg-gray-800/60">
          <div className="flex justify-between text-sm">
            <span className="text-gray-700 dark:text-gray-300">Coûtant calculé (composantes)</span>
            <span className="font-semibold text-gray-900 dark:text-gray-100">{formatCurrency(summary.total_cost)}</span>
          </div>
          {currentCost != null && (
            <div className="flex justify-between text-sm">
              <span className="text-gray-700 dark:text-gray-300">Coûtant de la fiche</span>
              <span className={`font-medium ${costDiffers ? 'text-orange-600 dark:text-orange-400' : 'text-gray-900 dark:text-gray-100'}`}>{formatCurrency(currentCost)}</span>
            </div>
          )}
          <div className="flex justify-between text-sm">
            <span className="text-gray-700 dark:text-gray-300">Kits assemblables avec le stock en main</span>
            <span className={`font-semibold ${summary.assemblable === 0 ? 'text-red-600 dark:text-red-400' : 'text-gray-900 dark:text-gray-100'}`}>
              {summary.assemblable == null ? '—' : summary.assemblable}
              {summary.limiting && summary.assemblable != null && (
                <span className="text-xs font-normal text-gray-500 dark:text-gray-400 ml-1">(limité par {summary.limiting})</span>
              )}
            </span>
          </div>
          {missing.length > 0 && (
            <div className="text-xs text-red-600 dark:text-red-400">
              {missing.length} composante(s) introuvable(s): elles ne sortiront pas de l'inventaire. Retirez-les ou corrigez le code.
            </div>
          )}
          {costDiffers && missing.length === 0 && (
            <button
              type="button"
              onClick={applyCost}
              disabled={applyingCost}
              className="w-full min-h-[44px] rounded-lg border border-orange-400 dark:border-orange-600 bg-white dark:bg-gray-900 text-orange-800 dark:text-orange-200 hover:bg-orange-50 dark:hover:bg-orange-900/30 disabled:opacity-50 text-sm font-medium flex items-center justify-center gap-2"
            >
              {applyingCost ? <Loader2 className="w-4 h-4 animate-spin" /> : <Calculator className="w-4 h-4" />}
              Appliquer ce coûtant au kit ({formatCurrency(summary.total_cost)}) — le vendant ne change pas
            </button>
          )}
        </div>
      )}
    </div>
  );
}
