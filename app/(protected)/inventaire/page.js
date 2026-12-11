/**
 * @file app/(protected)/inventaire/page.js
 * @description Module Inventaire — 2 onglets:
 *              - « Inventaire »: InventoryManager (recherche, fiches, mouvements, prix...)
 *              - « À Ajuster »: quantités à corriger notées sur le terrain (AdjustListManager),
 *                pastille orange = nombre d'articles en attente (même compteur que la navigation).
 *              `?onglet=ajuster` ouvre directement le 2e onglet.
 * @version 2.0.0
 * @date 2026-12-11
 * @changelog
 *   2.0.0 - Ajout onglet « À Ajuster » (liste des quantités d'inventaire à corriger)
 *   1.0.0 - Version initiale (InventoryManager seul)
 */

'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Warehouse, Scale } from 'lucide-react';
import InventoryManager from '../../../components/InventoryManager';
import AdjustListManager from '../../../components/adjust-list/AdjustListManager';
import { ADJUST_LIST_EVENT } from '../../../components/adjust-list/AddToAdjustButton';

export default function InventairePage() {
  const [tab, setTab] = useState('inventory'); // 'inventory' | 'adjust'
  const [adjustCount, setAdjustCount] = useState(0);

  const refreshCount = useCallback(async () => {
    try {
      const res = await fetch('/api/items-to-adjust?count=1');
      const json = await res.json();
      if (json.success) setAdjustCount(json.count || 0);
    } catch (e) {
      /* silencieux */
    }
  }, []);

  useEffect(() => {
    refreshCount();
    // Onglet demandé dans l'URL (ex.: depuis la pastille de la navigation)
    if (typeof window !== 'undefined') {
      const wanted = new URLSearchParams(window.location.search).get('onglet');
      if (wanted === 'ajuster') setTab('adjust');
    }
    const handler = () => refreshCount();
    window.addEventListener(ADJUST_LIST_EVENT, handler);
    return () => window.removeEventListener(ADJUST_LIST_EVENT, handler);
  }, [refreshCount]);

  return (
    <div className="max-w-6xl 2xl:max-w-none mx-auto">
      {/* Bascule d'onglets (InventoryManager a déjà son propre padding) */}
      <div className="flex items-center gap-2 mt-2 mx-2 sm:mx-4 border-b border-gray-200 dark:border-gray-700">
        <button
          onClick={() => setTab('inventory')}
          style={{ minHeight: '44px' }}
          className={`inline-flex items-center gap-2 px-4 py-2.5 -mb-px text-sm font-medium border-b-2 transition-colors ${
            tab === 'inventory'
              ? 'border-blue-600 text-blue-700 dark:text-blue-300'
              : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
          }`}
        >
          <Warehouse className="w-5 h-5" />
          Inventaire
        </button>
        <button
          onClick={() => setTab('adjust')}
          style={{ minHeight: '44px' }}
          className={`relative inline-flex items-center gap-2 px-4 py-2.5 -mb-px text-sm font-medium border-b-2 transition-colors ${
            tab === 'adjust'
              ? 'border-teal-600 text-teal-700 dark:text-teal-300'
              : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
          }`}
        >
          <Scale className="w-5 h-5" />
          À Ajuster
          {adjustCount > 0 && (
            <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-xs font-bold bg-orange-600 text-white">
              {adjustCount}
            </span>
          )}
        </button>
      </div>

      {tab === 'inventory' ? (
        <InventoryManager />
      ) : (
        <div className="p-2 sm:p-4">
          <AdjustListManager onCountChange={setAdjustCount} />
        </div>
      )}
    </div>
  );
}
