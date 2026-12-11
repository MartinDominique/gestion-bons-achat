/**
 * @file components/adjust-list/AddToAdjustButton.js
 * @description Bouton réutilisable « À ajuster »: marque un produit dont la quantité en
 *              inventaire est fausse, pour la corriger plus tard dans Inventaire → onglet
 *              « À Ajuster » (table items_to_adjust). Jumeau du panier « À commander »
 *              (order-list/AddToOrderButton.js), en sarcelle (teal) pour ne pas les confondre.
 *              - Tap seul: envoie code + description + unité + provenance. RIEN ne change
 *                dans le stock (la quantité comptée se tape sur la liste).
 *              - Retour visuel: chargement → « Noté ✓ » (ou « Déjà noté » si le produit
 *                y était) → retour à l'état initial.
 *              - Prévient la navigation (événement 'items-to-adjust-changed') pour que la
 *                pastille orange de l'onglet Inventaire se mette à jour tout de suite.
 *              - stopPropagation intégré (les lignes parentes sont cliquables), 44 px.
 *              Utilisé dans MaterialSelector (BT + BL), Soumissions, AF et Inventaire.
 * @version 1.0.0
 * @date 2026-12-11
 * @changelog
 *   1.0.0 - Version initiale (liste « À Ajuster »)
 */

'use client';

import { useState, useCallback } from 'react';
import { Scale, Check, Loader2, AlertCircle } from 'lucide-react';

export const ADJUST_LIST_EVENT = 'items-to-adjust-changed';

/** Avertit la navigation (pastille) et la liste qu'un article a été ajouté / retiré. */
export function notifyAdjustListChanged() {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(ADJUST_LIST_EVENT));
}

/**
 * Props:
 *  - item: { product_id, product_code, description, unit }
 *  - source: { type, id, number, clientName }  (où l'erreur a été constatée)
 *  - variant: 'icon' (défaut) | 'chip' | 'full'
 *  - label: texte affiché (défaut « À ajuster »)
 *  - onAdded: callback(result)
 */
export default function AddToAdjustButton({
  item,
  source = {},
  variant = 'icon',
  label = 'À ajuster',
  className = '',
  onAdded,
}) {
  const [status, setStatus] = useState('idle'); // idle | loading | done | merged | error
  const [errorMessage, setErrorMessage] = useState('');

  const handleClick = useCallback(
    async (e) => {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      if (status === 'loading') return;

      const code = item?.product_code || item?.product_id || null;
      if (!code) {
        setErrorMessage('Produit sans code');
        setStatus('error');
        setTimeout(() => setStatus('idle'), 2500);
        return;
      }

      setStatus('loading');
      try {
        const res = await fetch('/api/items-to-adjust', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            product_id: item?.product_id ?? null,
            product_code: code,
            description: item?.description ?? null,
            unit: item?.unit ?? null,
            source_type: source?.type ?? 'manual',
            source_id: source?.id ?? null,
            source_number: source?.number ?? null,
            client_name: source?.clientName ?? null,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error(json.error || 'Erreur');

        setStatus(json.merged ? 'merged' : 'done');
        notifyAdjustListChanged();
        onAdded?.(json);
        setTimeout(() => setStatus('idle'), 1800);
      } catch (err) {
        console.error('Erreur ajout à ajuster:', err);
        setErrorMessage(err.message || 'Erreur');
        setStatus('error');
        setTimeout(() => setStatus('idle'), 2500);
      }
    },
    [item, source, status, onAdded]
  );

  const iconSize = variant === 'icon' ? 20 : 16;
  let icon;
  if (status === 'loading') icon = <Loader2 className="animate-spin" size={iconSize} />;
  else if (status === 'done' || status === 'merged') icon = <Check size={iconSize} />;
  else if (status === 'error') icon = <AlertCircle size={iconSize} />;
  else icon = <Scale size={iconSize} />;

  let text = label;
  if (status === 'done') text = 'Noté';
  else if (status === 'merged') text = 'Déjà noté';
  else if (status === 'error') text = 'Erreur';

  const title =
    status === 'error'
      ? errorMessage
      : status === 'merged'
      ? 'Déjà dans la liste À Ajuster (provenance mise à jour)'
      : 'Quantité à ajuster: noter ce produit (Inventaire → À Ajuster)';

  const stateColor =
    status === 'done' || status === 'merged'
      ? 'bg-green-600 hover:bg-green-700 text-white'
      : status === 'error'
      ? 'bg-red-600 hover:bg-red-700 text-white'
      : 'bg-teal-600 hover:bg-teal-700 text-white';

  if (variant === 'icon') {
    return (
      <button
        type="button"
        onClick={handleClick}
        disabled={status === 'loading'}
        title={title}
        aria-label="Noter la quantité à ajuster"
        style={{ minHeight: '44px', minWidth: '44px' }}
        className={`inline-flex items-center justify-center rounded-lg transition-colors disabled:opacity-60 ${
          status === 'done' || status === 'merged'
            ? 'text-green-600 dark:text-green-400'
            : status === 'error'
            ? 'text-red-600 dark:text-red-400'
            : 'text-teal-600 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-900/30'
        } ${className}`}
      >
        {icon}
      </button>
    );
  }

  if (variant === 'full') {
    return (
      <button
        type="button"
        onClick={handleClick}
        disabled={status === 'loading'}
        title={title}
        style={{ minHeight: '44px' }}
        className={`w-full flex items-center justify-center gap-2 px-4 py-3 rounded-lg font-semibold transition-colors disabled:opacity-60 ${stateColor} ${className}`}
      >
        {icon}
        {text}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={status === 'loading'}
      title={title}
      style={{ minHeight: '44px' }}
      className={`inline-flex items-center gap-1 px-3 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-60 ${stateColor} ${className}`}
    >
      {icon}
      <span className="whitespace-nowrap">{text}</span>
    </button>
  );
}
