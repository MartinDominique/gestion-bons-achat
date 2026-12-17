/**
 * @file components/inventory/CostUpdateBadge.js
 * @description Petit badge INTERNE « 26/12 ▲ »: date de la dernière mise à jour du coûtant
 *              d'un produit (AA/MM, fuseau du Québec) + flèche rouge si le coûtant a monté,
 *              verte s'il a baissé (coûtant actuel vs précédent de la fiche). Infobulle avec le
 *              détail. Rien n'est rendu si la fiche n'a ni date ni historique.
 *              Jamais sur un document client (PDF, impression, courriel): écran seulement.
 *              Utilisé dans la Soumission (colonne « Màj coût ») et l'éditeur de facture.
 * @version 1.0.0
 * @date 2026-12-17
 * @changelog
 *   1.0.0 - Version initiale
 */

'use client';

import { ArrowUp, ArrowDown } from 'lucide-react';
import { formatCostDate, costTrend, costTrendTitle } from '../../lib/utils/costDate';

/**
 * @param {Object} props
 * @param {{ cost_price?: any, cost_price_1st?: any, cost_price_updated_at?: any }|null} props.product
 *        Fiche produit VIVANTE (pas la ligne du document)
 * @param {string} [props.className]
 * @param {string} [props.label] - préfixe optionnel (ex. « Coût màj: »)
 */
export default function CostUpdateBadge({ product, className = '', label = null }) {
  if (!product) return null;
  const date = formatCostDate(product.cost_price_updated_at);
  const trend = costTrend(product.cost_price, product.cost_price_1st);
  if (!date && !trend) return null;

  return (
    <span
      className={`inline-flex items-center gap-0.5 whitespace-nowrap font-mono text-[11px] text-gray-500 dark:text-gray-400 ${className}`}
      title={costTrendTitle(product)}
      data-cost-trend={trend || 'none'}
    >
      {label && <span className="font-sans">{label}</span>}
      <span>{date || '—'}</span>
      {trend === 'up' && <ArrowUp className="w-3 h-3 text-red-600 dark:text-red-400" aria-label="Coûtant en hausse" />}
      {trend === 'down' && <ArrowDown className="w-3 h-3 text-green-600 dark:text-green-400" aria-label="Coûtant en baisse" />}
    </span>
  );
}
