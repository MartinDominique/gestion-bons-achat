/**
 * @file components/inventory/KitBadge.js
 * @description Pastille « Kit » (produit assemblé) affichée à côté du code produit dans les
 *              listes (Inventaire, recherche BT/BL, recherche facture, lignes de facture).
 *              Rien n'est affiché si le produit n'est pas un kit.
 * @version 1.0.0
 * @date 2026-12-15
 * @changelog
 *   1.0.0 - Version initiale (produits assemblés)
 */

'use client';

import React from 'react';
import { Boxes } from 'lucide-react';
import { KIT_SHORT, KIT_LABEL, isKit } from '../../lib/constants/productKit';

/**
 * Props:
 *  - product: fiche produit (lit `is_kit`); ou `force` pour afficher sans fiche
 *  - count: nombre de composantes (optionnel, affiché « Kit · 5 »)
 *  - onClick: optionnel (ex. ouvrir l'onglet « Composantes »)
 *  - className: classes supplémentaires
 */
export default function KitBadge({ product, force = false, count = null, onClick, className = '', title }) {
  if (!force && !isKit(product)) return null;
  const label = count != null && count > 0 ? `${KIT_SHORT} · ${count}` : KIT_SHORT;
  const classes = `px-2 py-0.5 rounded text-[10px] font-semibold inline-flex items-center gap-1 border bg-cyan-100 dark:bg-cyan-900/40 text-cyan-800 dark:text-cyan-200 border-cyan-300 dark:border-cyan-700 ${onClick ? 'hover:bg-cyan-200 dark:hover:bg-cyan-900/60' : ''} ${className}`;
  const tooltip = title || `${KIT_LABEL}: ses composantes sortent de l'inventaire à sa place`;
  if (onClick) {
    return (
      <button type="button" onClick={(e) => { e.stopPropagation(); onClick(e); }} title={tooltip} className={classes}>
        <Boxes className="w-3 h-3" />
        {label}
      </button>
    );
  }
  return (
    <span title={tooltip} className={classes}>
      <Boxes className="w-3 h-3" />
      {label}
    </span>
  );
}
