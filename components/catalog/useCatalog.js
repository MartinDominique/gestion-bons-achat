/**
 * @file components/catalog/useCatalog.js
 * @description Catégories et marques côté navigateur: un seul chargement partagé par
 *              tous les écrans (Inventaire, fenêtre « Nouveau produit », Paramètres).
 *              - useCatalog() → { categories, tree, byId, brands, toReview, loading, error, reload,
 *                                 categoryLabel(id), brandName(id), addBrand(name) }
 *              - tree = catégories de niveau 1, chacune avec `children`
 *              - reload() relit le serveur et met à jour tous les écrans ouverts
 * @version 1.0.0
 * @date 2026-11-28
 * @changelog
 *   1.0.0 - Version initiale
 */
'use client';

import { useEffect, useState, useCallback } from 'react';

export const UNCLASSIFIED_SLUG = 'a-classer';

let cache = null;        // { categories, brands, toReview }
let pending = null;      // promesse en cours
const listeners = new Set();

async function fetchCatalog() {
  const [catRes, brandRes] = await Promise.all([
    fetch('/api/product-categories', { cache: 'no-store' }),
    fetch('/api/manufacturers', { cache: 'no-store' }),
  ]);
  const cat = await catRes.json();
  const brand = await brandRes.json();
  if (!catRes.ok || !cat.success) throw new Error(cat.error || 'Catégories indisponibles');
  if (!brandRes.ok || !brand.success) throw new Error(brand.error || 'Marques indisponibles');
  return { categories: cat.data || [], brands: brand.data || [], toReview: cat.to_review || 0 };
}

function load(force = false) {
  if (cache && !force) return Promise.resolve(cache);
  if (!pending) {
    pending = fetchCatalog()
      .then((data) => { cache = data; listeners.forEach((fn) => fn(data, null)); return data; })
      .catch((err) => { listeners.forEach((fn) => fn(cache, err)); throw err; })
      .finally(() => { pending = null; });
  }
  return pending;
}

export function useCatalog() {
  const [state, setState] = useState({ data: cache, error: null, loading: !cache });

  useEffect(() => {
    const onChange = (data, error) => setState({ data, error, loading: false });
    listeners.add(onChange);
    load().then((data) => setState({ data, error: null, loading: false })).catch((error) => setState((s) => ({ ...s, error, loading: false })));
    return () => { listeners.delete(onChange); };
  }, []);

  const reload = useCallback(() => load(true).catch(() => null), []);

  const categories = state.data?.categories || [];
  const brands = state.data?.brands || [];
  const byId = new Map(categories.map((c) => [c.id, c]));
  const tree = categories
    .filter((c) => c.parent_id == null)
    .map((top) => ({ ...top, children: categories.filter((c) => c.parent_id === top.id) }));

  const categoryLabel = (id, { full = false } = {}) => {
    const cat = byId.get(id);
    if (!cat) return '';
    const parent = cat.parent_id != null ? byId.get(cat.parent_id) : null;
    return full && parent ? `${parent.name} › ${cat.name}` : cat.name;
  };
  const brandName = (id) => brands.find((b) => b.id === id)?.name || '';
  const isUnclassified = (id) => byId.get(id)?.slug === UNCLASSIFIED_SLUG;
  const findBySlug = (slug) => categories.find((c) => c.slug === slug) || null;

  /** Crée la marque (ou retrouve celle qui existe) et la retourne. */
  const addBrand = async (name) => {
    const res = await fetch('/api/manufacturers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) throw new Error(json.error || 'Marque non créée');
    await load(true).catch(() => null);
    return json.data;
  };

  return {
    categories, tree, byId, brands,
    toReview: state.data?.toReview || 0,
    loading: state.loading, error: state.error,
    reload, categoryLabel, brandName, isUnclassified, findBySlug, addBrand,
  };
}
