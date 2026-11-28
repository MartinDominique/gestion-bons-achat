/**
 * @file components/catalog/CatalogSelects.js
 * @description Listes déroulantes partagées du catalogue.
 *              - CategorySelect: catégories à 2 niveaux (niveau 1 = groupe, niveau 2 = choix);
 *                `allowTop` permet aussi de choisir un niveau 1 (filtres)
 *              - BrandSelect: marques + « Nouvelle marque… » (création à la volée)
 *              Hauteur minimale 44 px (tablette).
 * @version 1.0.0
 * @date 2026-11-28
 * @changelog
 *   1.0.0 - Version initiale
 */
'use client';

import React, { useState } from 'react';
import { useCatalog, UNCLASSIFIED_SLUG } from './useCatalog';

const BASE =
  'w-full min-h-[44px] rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 shadow-sm focus:border-blue-500 focus:ring-blue-500 px-3 py-2 text-sm';

export function CategorySelect({ value, onChange, placeholder = 'Choisir une catégorie…', allowTop = false, includeUnclassified = true, className = '', disabled = false, id }) {
  const { tree, loading } = useCatalog();
  return (
    <select
      id={id}
      value={value == null ? '' : String(value)}
      onChange={(e) => onChange(e.target.value === '' ? null : parseInt(e.target.value, 10))}
      disabled={disabled || loading}
      className={`${BASE} ${className}`}
    >
      <option value="">{loading ? 'Chargement…' : placeholder}</option>
      {tree.filter((top) => top.slug !== UNCLASSIFIED_SLUG).map((top) => (
        <optgroup key={top.id} label={top.name}>
          {allowTop && <option value={top.id}>{top.name} (tout)</option>}
          {top.children.map((sub) => (
            <option key={sub.id} value={sub.id}>{sub.name}</option>
          ))}
        </optgroup>
      ))}
      {includeUnclassified && tree.filter((top) => top.slug === UNCLASSIFIED_SLUG).map((top) => (
        <option key={top.id} value={top.id}>{top.name}</option>
      ))}
    </select>
  );
}

const NEW = '__new__';
const NONE = '__none__';

export function BrandSelect({ value, onChange, placeholder = 'Choisir une marque…', allowNone = true, noneLabel = 'Aucune marque / inconnue', allowCreate = true, className = '', disabled = false, id }) {
  const { brands, loading, addBrand } = useCatalog();
  const [creating, setCreating] = useState(false);

  const handle = async (raw) => {
    if (raw === NEW) {
      const name = window.prompt('Nom de la nouvelle marque:');
      if (!name || !name.trim()) return;
      try {
        setCreating(true);
        const brand = await addBrand(name.trim());
        onChange(brand.id);
      } catch (err) {
        window.alert(err.message || 'La marque n\'a pas été créée.');
      } finally {
        setCreating(false);
      }
      return;
    }
    if (raw === NONE) { onChange(null, { none: true }); return; }
    onChange(raw === '' ? undefined : parseInt(raw, 10));
  };

  const current = value === null ? NONE : value === undefined ? '' : String(value);
  return (
    <select
      id={id}
      value={current}
      onChange={(e) => handle(e.target.value)}
      disabled={disabled || loading || creating}
      className={`${BASE} ${className}`}
    >
      <option value="">{loading ? 'Chargement…' : creating ? 'Création…' : placeholder}</option>
      {allowNone && <option value={NONE}>{noneLabel}</option>}
      {brands.map((b) => (
        <option key={b.id} value={b.id}>{b.name}</option>
      ))}
      {allowCreate && <option value={NEW}>+ Nouvelle marque…</option>}
    </select>
  );
}
