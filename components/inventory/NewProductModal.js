/**
 * @file components/inventory/NewProductModal.js
 * @description Fenêtre « Nouveau produit », LA MÊME partout: Gestion Inventaire, BT/BL
 *              (MaterialSelector), Soumissions et Achats fournisseurs.
 *              - Crée UNE fiche dans `products` (seule table de produits depuis le 2026-11-28)
 *              - Champs: code, unité, description, fournisseur, coûtant (CAD ou USD),
 *                vendant (boutons de marge 27 / 30 / 35 %), quantité de départ,
 *                « Tenu en stock » (coché par défaut; décoché = commande spéciale)
 *              - Refuse un code qui existe déjà (casse ignorée); avertit si un code
 *                semblable existe (tirets, espaces et accents ignorés)
 *              - Quantité de départ > 0: mouvement d'inventaire IN (historique)
 *              - Ne modifie JAMAIS une fiche existante
 *              - Dans un document (prop onUseExisting): un code qui existe déjà peut être
 *                ajouté tel quel au document, sans toucher sa fiche
 * @version 2.0.0
 * @date 2026-11-29
 * @changelog
 *   2.0.0 - Composant unique: utilisé aussi par BT/BL, Soumissions et AF (props initial, onUseExisting, createLabel, showStartQty). Catégorie et marque demandées partout: plus de produit créé sans classement depuis un document
 *   1.1.0 - Catégorie et marque obligatoires, avec suggestion automatique selon le code et la description (un tap pour l'accepter); « À classer » et « Aucune marque / inconnue » permis
 *   1.0.0 - Version initiale
 */
'use client';

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Plus, Loader2, AlertCircle } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { unitOptionsWith } from '../../lib/constants/units';
import { normalizeSearchKey } from '../../lib/utils/productSearch';
import { CURRENCY_CAD, CURRENCY_USD, safeCurrencyUpdates } from '../../lib/utils/currency';
import CostPriceField, { useExchangeRate } from '../currency/CostPriceField';
import { STOCKED_FIELD_LABEL, SPECIAL_ORDER_LABEL, NEW_PRODUCT_LABEL } from '../../lib/constants/productStock';
import { classifyProduct } from '../../lib/catalog/classify';
import { useCatalog } from '../catalog/useCatalog';
import { CategorySelect, BrandSelect } from '../catalog/CatalogSelects';

const MARGINS = [27, 30, 35];
const escapeLike = (value) => String(value).replace(/[\\%_]/g, (c) => `\\${c}`);

const EMPTY = {
  code: '',
  unit: 'Un',
  description: '',
  supplier: '',
  cost_price: '',
  selling_price: '',
  stock_qty: '',
  stocked: true,
  purchase_currency: CURRENCY_CAD,
  cost_price_usd: '',
  category_id: null,          // obligatoire (« À classer » permis)
  manufacturer_id: undefined, // obligatoire: une marque, ou null = « Aucune marque / inconnue »
};

const inputClass =
  'w-full min-h-[44px] rounded-lg border border-gray-300 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 shadow-sm focus:border-blue-500 focus:ring-blue-500 p-3';
const labelClass = 'block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1';

/**
 * Props:
 *  - onClose(): ferme sans rien créer
 *  - onCreated(product): fiche créée (ligne `products` complète)
 *  - userLabel: nom court de l'utilisateur (note du mouvement d'inventaire)
 *  - initial: valeurs de départ { code, description, supplier, stocked } (facultatif)
 *  - onUseExisting(product): dans un document; si le code existe déjà, offre de
 *    l'ajouter tel quel (sa fiche n'est jamais modifiée)
 *  - createLabel: texte du bouton (défaut « Créer le produit »)
 *  - showStartQty: affiche « Quantité de départ » (défaut true; false dans un document)
 */
export default function NewProductModal({
  onClose,
  onCreated,
  userLabel = 'utilisateur',
  initial = null,
  onUseExisting = null,
  createLabel = 'Créer le produit',
  showStartQty = true,
}) {
  const [start] = useState(() => ({
    ...EMPTY,
    ...(initial?.code ? { code: String(initial.code) } : {}),
    ...(initial?.description ? { description: String(initial.description) } : {}),
    ...(initial?.supplier ? { supplier: String(initial.supplier) } : {}),
    ...(typeof initial?.stocked === 'boolean' ? { stocked: initial.stocked } : {}),
  }));
  const [form, setForm] = useState(start);
  const [existing, setExisting] = useState(null); // fiche déjà au catalogue (même code)
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [similar, setSimilar] = useState(null); // codes semblables à confirmer
  const [mounted, setMounted] = useState(false);
  const exchange = useExchangeRate();
  const catalog = useCatalog();

  // Suggestions automatiques selon le code et la description (mêmes règles que le classement initial)
  const suggestion = classifyProduct({ product_id: form.code, description: form.description });
  const suggestedCategory = suggestion.category && suggestion.confidence !== 'none' ? catalog.findBySlug(suggestion.category) : null;
  const suggestedBrand = suggestion.brand?.manufacturer
    ? catalog.brands.find((b) => b.name === suggestion.brand.manufacturer) || null
    : null;

  useEffect(() => { setMounted(true); }, []);

  const dirty = Object.keys(EMPTY).some((k) => form[k] !== start[k]);

  const close = () => {
    if (saving) return;
    if (dirty && !window.confirm('Fermer sans créer le produit ?')) return;
    onClose();
  };

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const set = (patch) => {
    setForm((prev) => ({ ...prev, ...patch }));
    setError('');
    setSimilar(null);
    setExisting(null);
  };

  const cost = parseFloat(form.cost_price) || 0;
  const selling = parseFloat(form.selling_price) || 0;
  const marginPct = cost > 0 && selling > 0 ? ((selling - cost) / cost) * 100 : null;

  // Code déjà au catalogue (casse ignorée) → la fiche complète, sinon null
  const findExisting = async (code) => {
    const { data, error: err } = await supabase
      .from('products')
      .select('*')
      .ilike('product_id', escapeLike(code))
      .limit(1);
    if (err) throw err;
    return data && data.length > 0 ? data[0] : null;
  };

  // Dans un document: dès qu'on quitte le champ Code, signaler un produit qui existe déjà
  const checkCodeOnBlur = async () => {
    const code = form.code.trim().toUpperCase();
    setForm((prev) => ({ ...prev, code }));
    if (!code || !onUseExisting) return;
    try {
      const found = await findExisting(code);
      if (found) setExisting(found);
    } catch (err) {
      console.error('Vérification du code:', err);
    }
  };

  const save = async (confirmedSimilar = false) => {
    const code = form.code.trim().toUpperCase();
    const description = form.description.trim().toUpperCase();
    if (!code || !description) {
      setError('Le code et la description sont requis.');
      return;
    }
    if (form.selling_price === '' || isNaN(parseFloat(form.selling_price))) {
      setError('Le prix vendant est requis (mettre 0 s\'il n\'est pas connu).');
      return;
    }
    if (form.category_id == null) {
      setError('Choisissez une catégorie (ou « À classer » si vous ne savez pas).');
      return;
    }
    if (form.manufacturer_id === undefined) {
      setError('Choisissez une marque (ou « Aucune marque / inconnue »).');
      return;
    }
    const qty = showStartQty ? (parseFloat(form.stock_qty) || 0) : 0;
    if (qty < 0) {
      setError('La quantité de départ ne peut pas être négative.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      // 1. Code déjà utilisé (casse ignorée) → refus
      const found = await findExisting(code);
      if (found) {
        if (onUseExisting) setExisting(found);
        else setError(`Le code ${found.product_id} existe déjà (${found.description || 'sans description'}). Ouvrez sa fiche avec la recherche.`);
        return;
      }

      // 2. Codes semblables (tirets, espaces, accents ignorés) → confirmation
      if (!confirmedSimilar) {
        const key = normalizeSearchKey(code);
        const res = await fetch(`/api/products/search?search=${encodeURIComponent(code)}&limit=50`, { cache: 'no-store' });
        const json = res.ok ? await res.json() : null;
        const twins = (json?.data || []).filter((p) => normalizeSearchKey(p.product_id) === key);
        if (twins.length > 0) {
          setSimilar(twins);
          return;
        }
      }

      // 3. Création
      const row = {
        product_id: code,
        description,
        unit: form.unit || 'Un',
        supplier: form.supplier.trim().toUpperCase() || null,
        cost_price: cost,
        selling_price: selling,
        stock_qty: qty,
        product_group: 'Divers',
        is_non_inventory: !form.stocked,
        category_id: form.category_id,
        category_status: catalog.isUnclassified(form.category_id) ? 'a_valider' : 'manuel',
        manufacturer_id: form.manufacturer_id ?? null,
        price_updated_at: new Date().toISOString(),
        ...(await safeCurrencyUpdates(supabase, {
          currency: form.purchase_currency,
          usdAmount: form.cost_price_usd,
          marketRate: exchange.rate,
          feePercent: exchange.feePercent,
        })),
      };
      const { data: created, error: insErr } = await supabase
        .from('products')
        .insert([row])
        .select()
        .single();
      if (insErr) throw insErr;

      // 4. Quantité de départ: trace dans l'historique des mouvements
      if (qty > 0) {
        const { error: mvtErr } = await supabase.from('inventory_movements').insert({
          product_id: created.product_id,
          product_description: created.description,
          product_group: created.product_group || '',
          unit: created.unit || 'UN',
          movement_type: 'IN',
          quantity: qty,
          unit_cost: cost,
          total_cost: Math.round(qty * cost * 100) / 100,
          reference_type: 'manual_edit',
          reference_id: null,
          reference_number: null,
          notes: `Création du produit: quantité de départ ${qty} par ${userLabel}`,
          created_at: new Date().toISOString(),
        });
        if (mvtErr) console.error('Mouvement de création non enregistré:', mvtErr.message);
      }

      catalog.reload();
      onCreated(created);
    } catch (err) {
      console.error('Erreur création produit:', err);
      setError(`Le produit n'a pas été créé: ${err.message || 'erreur inconnue'}`);
    } finally {
      setSaving(false);
    }
  };

  if (!mounted) return null;

  return createPortal(
    <div className="fixed inset-0 bg-black bg-opacity-60 flex items-end sm:items-center justify-center z-[70] p-0 sm:p-4">
      <div className="bg-white dark:bg-gray-900 rounded-t-lg sm:rounded-lg w-full max-w-xl max-h-[92vh] flex flex-col">
        <div className="bg-blue-600 text-white px-5 py-3 rounded-t-lg flex items-center justify-between">
          <div className="font-semibold flex items-center gap-2">
            <Plus className="w-5 h-5" /> {NEW_PRODUCT_LABEL}
          </div>
          <button
            type="button"
            onClick={close}
            disabled={saving}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-white/20"
            aria-label="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className={labelClass}>Code du produit *</label>
              <input
                type="text"
                value={form.code}
                onChange={(e) => set({ code: e.target.value })}
                onBlur={checkCodeOnBlur}
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                autoFocus
                className={`${inputClass} font-mono uppercase`}
                placeholder="Ex. CA7-9-10-120"
              />
            </div>
            <div>
              <label className={labelClass}>Unité</label>
              <select value={form.unit} onChange={(e) => set({ unit: e.target.value })} className={inputClass}>
                {unitOptionsWith(form.unit).map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className={labelClass}>Description *</label>
            <input
              type="text"
              value={form.description}
              onChange={(e) => set({ description: e.target.value })}
              onBlur={() => setForm((prev) => ({ ...prev, description: prev.description.toUpperCase() }))}
              autoCorrect="on"
              autoCapitalize="sentences"
              spellCheck={true}
              className={`${inputClass} uppercase`}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Catégorie *</label>
              <CategorySelect value={form.category_id} onChange={(id) => set({ category_id: id })} />
              {suggestedCategory && suggestedCategory.id !== form.category_id && (
                <button
                  type="button"
                  onClick={() => set({ category_id: suggestedCategory.id })}
                  className="mt-2 w-full min-h-[44px] px-3 rounded-lg border border-amber-400 dark:border-amber-600 text-xs font-medium text-amber-900 dark:text-amber-200 hover:bg-amber-50 dark:hover:bg-amber-900/30 text-left"
                >
                  Suggestion: {catalog.categoryLabel(suggestedCategory.id, { full: true })}
                </button>
              )}
            </div>
            <div>
              <label className={labelClass}>Marque (fabricant) *</label>
              <BrandSelect value={form.manufacturer_id} onChange={(id) => set({ manufacturer_id: id })} />
              {suggestedBrand && suggestedBrand.id !== form.manufacturer_id && (
                <button
                  type="button"
                  onClick={() => set({ manufacturer_id: suggestedBrand.id })}
                  className="mt-2 w-full min-h-[44px] px-3 rounded-lg border border-amber-400 dark:border-amber-600 text-xs font-medium text-amber-900 dark:text-amber-200 hover:bg-amber-50 dark:hover:bg-amber-900/30 text-left"
                >
                  Suggestion: {suggestedBrand.name}
                </button>
              )}
            </div>
          </div>

          <div>
            <label className={labelClass}>Fournisseur</label>
            <input
              type="text"
              value={form.supplier}
              onChange={(e) => set({ supplier: e.target.value })}
              autoCorrect="on"
              autoCapitalize="sentences"
              spellCheck={true}
              className={`${inputClass} uppercase`}
              placeholder="Facultatif"
            />
          </div>

          <div className={form.purchase_currency === CURRENCY_USD ? 'space-y-3' : 'grid grid-cols-2 gap-3'}>
            <CostPriceField
              currency={form.purchase_currency}
              usdAmount={form.cost_price_usd}
              cadValue={form.cost_price}
              exchange={exchange}
              onChange={({ currency, usdAmount, cad }) =>
                set({
                  purchase_currency: currency,
                  cost_price_usd: usdAmount,
                  cost_price: currency === CURRENCY_USD ? (cad ?? 0).toString() : (cad ?? '').toString(),
                })
              }
            />
            <div>
              <label className={labelClass}>Prix vendant *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                inputMode="decimal"
                value={form.selling_price}
                onChange={(e) => set({ selling_price: e.target.value })}
                onFocus={(e) => e.target.select()}
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                className={inputClass}
                placeholder="0.00"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-gray-600 dark:text-gray-400">Marge sur le coûtant:</span>
            {MARGINS.map((m) => (
              <button
                key={m}
                type="button"
                disabled={cost <= 0}
                onClick={() => set({ selling_price: (cost * (1 + m / 100)).toFixed(2) })}
                className="min-h-[44px] px-4 rounded-lg border border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300 text-sm font-medium hover:bg-blue-50 dark:hover:bg-blue-900/30 disabled:opacity-40"
              >
                {m} %
              </button>
            ))}
            {marginPct != null && (
              <span className="text-sm font-medium text-gray-700 dark:text-gray-300">= {marginPct.toFixed(1)} %</span>
            )}
          </div>

          {showStartQty && (
          <div>
            <label className={labelClass}>Quantité de départ (en main)</label>
            <input
              type="number"
              min="0"
              inputMode="decimal"
              value={form.stock_qty}
              onChange={(e) => set({ stock_qty: e.target.value })}
              onFocus={(e) => e.target.select()}
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              className={inputClass}
              placeholder="0"
            />
          </div>
          )}

          <label className="flex items-start gap-3 min-h-[44px] cursor-pointer rounded-lg border border-gray-200 dark:border-gray-700 p-3">
            <input
              type="checkbox"
              checked={form.stocked}
              onChange={(e) => set({ stocked: e.target.checked })}
              className="mt-0.5 h-5 w-5 rounded border-gray-300 dark:border-gray-600 text-blue-600 focus:ring-blue-500"
            />
            <span className="text-sm">
              <span className="font-medium text-gray-900 dark:text-gray-100">{STOCKED_FIELD_LABEL}</span>
              <span className="block text-xs text-gray-500 dark:text-gray-400">
                Décoché = « {SPECIAL_ORDER_LABEL} »: produit commandé au besoin.
              </span>
            </span>
          </label>

          {existing && (
            <div className="rounded-lg border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-900/20 p-3 text-sm text-blue-900 dark:text-blue-200">
              <div className="font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" /> Ce code existe déjà dans l'inventaire:
              </div>
              <div className="mt-1">
                <span className="font-mono">{existing.product_id}</span> — {existing.description || 'sans description'}
              </div>
              <button
                type="button"
                onClick={() => onUseExisting(existing)}
                disabled={saving}
                className="mt-3 min-h-[44px] px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium disabled:opacity-50"
              >
                Ajouter ce produit tel quel
              </button>
              <div className="mt-2 text-xs">Sa fiche n'est pas modifiée. Pour un nouveau produit, changez le code.</div>
            </div>
          )}

          {similar && (
            <div className="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 p-3 text-sm text-amber-900 dark:text-amber-200">
              <div className="font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" /> Un code semblable existe déjà:
              </div>
              <ul className="mt-1 space-y-0.5">
                {similar.map((p) => (
                  <li key={p.product_id}>• <span className="font-mono">{p.product_id}</span> — {p.description}</li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => save(true)}
                disabled={saving}
                className="mt-3 min-h-[44px] px-4 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-medium disabled:opacity-50"
              >
                Créer quand même
              </button>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-900/20 p-3 text-sm text-red-700 dark:text-red-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> {error}
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t dark:border-gray-700 flex gap-3">
          <button
            type="button"
            onClick={close}
            disabled={saving}
            className="flex-1 min-h-[44px] rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 font-medium hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={() => save(false)}
            disabled={saving}
            className="flex-1 min-h-[44px] rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            {createLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
