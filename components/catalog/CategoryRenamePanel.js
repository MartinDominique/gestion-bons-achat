/**
 * @file components/catalog/CategoryRenamePanel.js
 * @description Paramètres → « Catégories de produits »: renommer une catégorie ou une
 *              sous-catégorie. Renommage seulement (décision Martin, 2026-11-28): pas
 *              d'ajout, de suppression ni de déplacement. Le nombre de produits de
 *              chaque catégorie est affiché à titre indicatif.
 * @version 1.0.0
 * @date 2026-11-28
 * @changelog
 *   1.0.0 - Version initiale
 */
'use client';

import React, { useState } from 'react';
import { Tags, Pencil, Check, X, Loader2, ChevronDown, ChevronRight } from 'lucide-react';
import { useCatalog, UNCLASSIFIED_SLUG } from './useCatalog';

function Row({ category, indent = false, onSaved }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(category.name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const locked = category.slug === UNCLASSIFIED_SLUG;

  const save = async () => {
    const next = name.trim();
    if (!next) { setError('Le nom ne peut pas être vide.'); return; }
    if (next === category.name) { setEditing(false); return; }
    try {
      setSaving(true);
      setError('');
      const res = await fetch(`/api/product-categories/${category.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: next }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Erreur');
      setEditing(false);
      onSaved();
    } catch (err) {
      setError(err.message || 'Le nom n\'a pas été enregistré.');
    } finally {
      setSaving(false);
    }
  };

  const cancel = () => { setName(category.name); setError(''); setEditing(false); };

  return (
    <div className={`${indent ? 'pl-8' : ''}`}>
      <div className="flex items-center gap-2 py-1">
        {editing ? (
          <>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') cancel(); }}
              autoFocus
              autoCorrect="on"
              autoCapitalize="sentences"
              spellCheck={true}
              maxLength={80}
              className="flex-1 min-h-[44px] rounded-lg border border-blue-400 dark:border-blue-600 dark:bg-gray-800 dark:text-gray-100 px-3 text-sm"
            />
            <button type="button" onClick={save} disabled={saving} title="Enregistrer"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            </button>
            <button type="button" onClick={cancel} disabled={saving} title="Annuler"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300">
              <X className="w-4 h-4" />
            </button>
          </>
        ) : (
          <>
            <span className={`flex-1 text-sm ${indent ? 'text-gray-700 dark:text-gray-300' : 'font-semibold text-gray-900 dark:text-gray-100'}`}>
              {category.name}
            </span>
            <span className="text-xs text-gray-500 dark:text-gray-400 tabular-nums">{category.product_count}</span>
            {!locked && (
              <button type="button" onClick={() => setEditing(true)} title="Renommer"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-gray-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30">
                <Pencil className="w-4 h-4" />
              </button>
            )}
          </>
        )}
      </div>
      {error && <p className="text-xs text-red-600 dark:text-red-400 pb-1">{error}</p>}
    </div>
  );
}

export default function CategoryRenamePanel() {
  const { tree, loading, error, reload } = useCatalog();
  const [open, setOpen] = useState({});

  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg border border-gray-200 dark:border-gray-700 p-6">
      <h2 className="text-lg font-semibold text-gray-800 dark:text-gray-200 mb-1 flex items-center gap-2">
        <Tags className="w-5 h-5" /> Catégories de produits
      </h2>
      <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">
        Vous pouvez renommer une catégorie ou une sous-catégorie. Le nombre à droite est le nombre de produits classés dedans.
      </p>

      {loading && <p className="text-sm text-gray-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Chargement…</p>}
      {error && <p className="text-sm text-red-600 dark:text-red-400">Catégories indisponibles: {error.message}</p>}

      <div className="divide-y divide-gray-100 dark:divide-gray-800">
        {tree.map((top) => {
          const isOpen = !!open[top.id];
          const total = top.product_count + top.children.reduce((sum, c) => sum + c.product_count, 0);
          return (
            <div key={top.id} className="py-1">
              <div className="flex items-center gap-1">
                {top.children.length > 0 ? (
                  <button type="button" onClick={() => setOpen((o) => ({ ...o, [top.id]: !isOpen }))}
                    title={isOpen ? 'Replier' : 'Déplier'}
                    className="min-h-[44px] min-w-[36px] flex items-center justify-center text-gray-500">
                    {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                  </button>
                ) : <span className="min-w-[36px]" />}
                <div className="flex-1">
                  <Row category={{ ...top, product_count: total }} onSaved={reload} />
                </div>
              </div>
              {isOpen && top.children.map((sub) => (
                <Row key={sub.id} category={sub} indent onSaved={reload} />
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
