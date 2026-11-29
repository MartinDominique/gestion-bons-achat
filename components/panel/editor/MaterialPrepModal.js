/**
 * @file components/panel/editor/MaterialPrepModal.js
 * @description Panneau virtuel — écran « Matériel de la soumission » de l'éditeur.
 *              Toutes les lignes de la soumission liée dans UN tableau, pour les classer et
 *              saisir leurs dimensions sans passer par l'Inventaire:
 *              - une rangée par code: emplacement (rail DIN, fond vissé, porte, paroi, terrain,
 *                accessoire, « pas dans le panneau »), forme ronde, L (ou Ø) × H × P, dégagement
 *              - cases à cocher + « Tout cocher » → même emplacement pour plusieurs lignes d'un coup
 *              - filtres « À classer » / « Dimensions manquantes » / « Prêtes » et recherche:
 *                rien n'est oublié (compteur de lignes à classer toujours visible)
 *              - Entrée dans un champ = même champ de la ligne suivante (saisie en colonne)
 *              - « Détails » ouvre la fiche complète (dégagements par côté, chaleur, pièce répétée…)
 *              - « Enregistrer »: écrit les fiches (panel_specs) en une requête, recalcule le
 *                résumé de l'import, puis dépose les pièces prêtes dans la zone « à placer »
 *              Les fiches sont les mêmes que celles de l'Inventaire (onglet « Panneau »).
 *              Les pièces déjà placées sur le plan ne sont jamais modifiées.
 * @version 1.0.0
 * @date 2026-11-29
 * @changelog
 *   1.0.0 - Version initiale
 */
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { X, Loader2, Search, AlertTriangle, Check, FileText } from 'lucide-react';
import PanelSpecPanel from '../PanelSpecPanel';
import { UnitToggle } from '../usePanelUnit';
import { fromMm, toMm, missingDimensions, ON_BACKPLATE_MOUNTINGS } from '../../../lib/panel/specs';

const PLACES = [
  { value: 'din', label: 'Rail DIN' },
  { value: 'backplate', label: 'Fond (vissé)' },
  { value: 'door', label: 'Porte' },
  { value: 'wall', label: 'Paroi (côté / dessus)' },
  { value: 'field', label: 'Terrain' },
  { value: 'accessory', label: 'Accessoire' },
  { value: 'off', label: 'Pas dans le panneau' },
];
const WITH_DIMS = ['din', 'backplate', 'door'];
const MAX_PER_LINE = 60;

const CODE_ATTRS = { autoCorrect: 'off', autoCapitalize: 'off', spellCheck: false };
const CELL_INPUT =
  'w-full min-w-[4.5rem] px-2 min-h-[44px] border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-right ' +
  'bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-teal-500 focus:border-teal-500 ' +
  'disabled:bg-gray-100 dark:disabled:bg-gray-900 disabled:text-gray-400';
const SELECT_BASE =
  'px-2 min-h-[44px] border border-gray-300 dark:border-gray-600 rounded-lg text-sm ' +
  'bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-teal-500 focus:border-teal-500';
const SELECT = `w-full ${SELECT_BASE}`;
const BTN =
  'min-h-[44px] px-3 inline-flex items-center justify-center gap-1.5 rounded-lg border border-gray-300 dark:border-gray-600 ' +
  'text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-40';
const CHECK = 'w-5 h-5 rounded border-gray-400 text-teal-600 focus:ring-teal-500';

const f = (v) => {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(n) ? n : null;
};
const same = (a, b) => (a == null && b == null) || (a != null && b != null && Math.abs(a - b) < 0.005);
const display = (v) => (v == null ? '' : String(v).replace('.', ','));
const depthKey = (place) => (place === 'door' ? 'rear_depth_mm' : 'depth_mm');
const widthKey = (spec) => (spec?.is_repeated ? 'unit_width_mm' : 'width_mm');

/** Ce que l'écran montre pour une fiche (ou pour un produit sans fiche). */
function draftFromSpec(spec) {
  if (!spec) return { place: 'none', round: false, w: null, h: null, d: null, clr: null, clrMixed: false, clrTouched: false };
  const place = spec.kind === 'enclosure' ? 'enclosure' : !spec.active ? 'off' : (spec.mounting || 'none');
  const cl = ['clearance_top_mm', 'clearance_bottom_mm', 'clearance_left_mm', 'clearance_right_mm'].map((k) => f(spec[k]) || 0);
  const mixed = cl.some((c) => !same(c, cl[0]));
  return {
    place,
    round: spec.shape === 'round',
    w: f(spec[widthKey(spec)]),
    h: f(spec.height_mm),
    d: f(spec[depthKey(spec.mounting)]),
    clr: mixed ? null : cl[0],
    clrMixed: mixed,
    clrTouched: false,
  };
}

/** Champs à envoyer pour une rangée (null = rien à enregistrer). */
function payloadFor(row, draft) {
  const spec = row.spec;
  const base = draftFromSpec(spec);
  if (draft.place === 'enclosure' || draft.place === 'none') return null;
  const out = {};
  if (draft.place !== base.place) {
    if (draft.place === 'off') {
      out.active = false;
      if (!spec) out.kind = 'component';
    } else {
      out.active = true;
      out.kind = 'component';
      out.mounting = draft.place;
    }
  }
  if (WITH_DIMS.includes(draft.place)) {
    if (draft.round !== (spec?.shape === 'round')) out.shape = draft.round ? 'round' : 'rect';
    if (!same(draft.w, f(spec?.[widthKey(spec)]))) out[widthKey(spec)] = draft.w;
    // Pièce ronde: un seul champ (diamètre), la hauteur suit
    const h = draft.round && !spec?.is_repeated ? draft.w : draft.h;
    if (!same(h, f(spec?.height_mm))) out.height_mm = h;
    const dk = depthKey(draft.place);
    if (!same(draft.d, f(spec?.[dk]))) out[dk] = draft.d;
    if (draft.clrTouched && draft.place !== 'door') {
      const c = draft.clr || 0;
      out.clearance_top_mm = c; out.clearance_bottom_mm = c; out.clearance_left_mm = c; out.clearance_right_mm = c;
    }
  }
  return Object.keys(out).length ? { product_code: row.code, ...out } : null;
}

/** État d'une rangée selon ce qui est à l'écran (avant même d'enregistrer). */
function stateOf(row, draft) {
  if (!row.code) return { key: 'nocode', label: 'Ligne sans N° de produit', tone: 'gray' };
  if (!row.product_found) return { key: 'noproduct', label: 'Produit absent de l\'inventaire', tone: 'gray' };
  if (draft.place === 'enclosure') return { key: 'enclosure', label: 'Boîtier (onglet Boîtier)', tone: 'gray' };
  if (draft.place === 'none') return { key: 'todo', label: 'À classer', tone: 'red' };
  if (draft.place === 'off') return { key: 'off', label: 'Pas dans le panneau', tone: 'gray' };
  if (!ON_BACKPLATE_MOUNTINGS.includes(draft.place)) {
    if (draft.place === 'door') {
      const known = draft.w && (draft.round || draft.h);
      return { key: 'ready', label: known ? 'Prête (porte)' : 'Porte — gabarit 40 mm', tone: known ? 'green' : 'amber' };
    }
    return { key: 'offplate', label: 'Hors fond', tone: 'gray' };
  }
  const spec = row.spec || {};
  const missing = missingDimensions({
    ...spec, kind: 'component', mounting: draft.place,
    [widthKey(spec)]: draft.w, height_mm: draft.round && !spec.is_repeated ? draft.w : draft.h, depth_mm: draft.d,
  });
  return missing.length
    ? { key: 'missing', label: `Manque: ${missing.join(', ').toLowerCase()}`, tone: 'amber' }
    : { key: 'ready', label: 'Prête', tone: 'green' };
}

const TONES = {
  red: 'text-red-700 dark:text-red-400',
  amber: 'text-amber-700 dark:text-amber-400',
  green: 'text-green-700 dark:text-green-400',
  gray: 'text-gray-500 dark:text-gray-400',
};

/** Champ de longueur compact (mm ou po selon la bascule; toujours gardé en mm). */
function LengthCell({ valueMm, unit, onChangeMm, disabled, placeholder, label, row, col }) {
  const [text, setText] = useState(display(fromMm(valueMm, unit)));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(display(fromMm(valueMm, unit)));
  }, [valueMm, unit]);
  const onKeyDown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    // Entrée = même champ, ligne suivante (saisie en colonne)
    const all = Array.from(document.querySelectorAll(`[data-prep-col="${col}"]:not(:disabled)`));
    const next = all.find((el) => Number(el.getAttribute('data-prep-row')) > row);
    if (next) next.focus(); else e.target.blur();
  };
  return (
    <input
      type="text" inputMode="decimal" value={disabled ? '' : text} disabled={disabled}
      placeholder={disabled ? '—' : placeholder} aria-label={label}
      data-prep-col={col} data-prep-row={row}
      onFocus={(e) => { focused.current = true; e.target.select(); }}
      onBlur={() => { focused.current = false; setText(display(fromMm(valueMm, unit))); }}
      onChange={(e) => { setText(e.target.value); onChangeMm(toMm(e.target.value, unit)); }}
      onKeyDown={onKeyDown}
      className={CELL_INPUT}
      {...CODE_ATTRS}
    />
  );
}

export default function MaterialPrepModal({
  layoutId, layout, items, pendingIds, unit, onUnitChange, userId, onClose, onApplied, onLibraryChanged,
}) {
  const [rows, setRows] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [loadError, setLoadError] = useState('');
  const [filter, setFilter] = useState('todo');
  const [search, setSearch] = useState('');
  const [checked, setChecked] = useState({});
  const [bulkPlace, setBulkPlace] = useState('din');
  const [addToPlan, setAddToPlan] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null); // { tone, text, errors? }
  const [detail, setDetail] = useState(null);   // { code, description }
  const [detailDirty, setDetailDirty] = useState(false);
  const firstLoad = useRef(true);

  const applyRows = useCallback((nextRows, keepDraftsExcept = null) => {
    setRows(nextRows);
    setDrafts((cur) => {
      const next = {};
      nextRows.forEach((r) => {
        if (!r.code) return;
        // keepDraftsExcept: on garde la saisie en cours, sauf pour les codes rechargés
        next[r.code] = keepDraftsExcept && !keepDraftsExcept.has(r.code) && cur[r.code] ? cur[r.code] : draftFromSpec(r.spec);
      });
      return next;
    });
  }, []);

  const load = useCallback(async (keepDraftsExcept = null) => {
    try {
      const res = await fetch(`/api/panel-layouts/${layoutId}/materials`);
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error([json.error, json.details].filter(Boolean).join(' — ') || 'Erreur');
      applyRows(json.rows || [], keepDraftsExcept);
      if (firstLoad.current) {
        firstLoad.current = false;
        // Rien à classer: on montre tout plutôt qu'une liste vide
        const todo = (json.rows || []).some((r) => r.code && r.product_found && draftFromSpec(r.spec).place === 'none');
        if (!todo) setFilter('all');
      }
      return json.rows || [];
    } catch (e) {
      setLoadError(e.message);
      return null;
    }
  }, [layoutId, applyRows]);

  useEffect(() => { load(); }, [load]);

  const payloads = useMemo(
    () => (rows || []).map((r) => (r.code && r.product_found && drafts[r.code] ? payloadFor(r, drafts[r.code]) : null)).filter(Boolean),
    [rows, drafts]
  );
  const dirty = payloads.length;

  // Avertit avant de quitter la page avec une saisie non enregistrée
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const close = useCallback(() => {
    if (saving) return;
    if (dirty && !window.confirm(`${dirty} ligne${dirty > 1 ? 's' : ''} modifiée${dirty > 1 ? 's' : ''} non enregistrée${dirty > 1 ? 's' : ''}. Fermer sans enregistrer ?`)) return;
    onClose();
  }, [dirty, saving, onClose]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !detail) close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close, detail]);

  const states = useMemo(() => {
    const out = {};
    (rows || []).forEach((r, k) => { out[k] = stateOf(r, drafts[r.code] || draftFromSpec(r.spec)); });
    return out;
  }, [rows, drafts]);

  const counts = useMemo(() => {
    const c = { all: (rows || []).length, todo: 0, missing: 0, ready: 0 };
    Object.values(states).forEach((s) => { if (c[s.key] != null) c[s.key] += 1; });
    return c;
  }, [rows, states]);

  const inPlan = useMemo(() => {
    const pending = new Set(pendingIds);
    const out = {};
    items.forEach((i) => {
      if (i.kind !== 'component' || !i.product_id) return;
      const o = out[i.product_id] || (out[i.product_id] = { total: 0, placed: 0 });
      o.total += 1;
      if (!pending.has(i.id)) o.placed += 1;
    });
    return out;
  }, [items, pendingIds]);

  // Les lignes d'un filtre sont figées au moment où on le choisit (ou après un enregistrement):
  // une ligne qu'on vient de classer reste sous les yeux pour y entrer ses mesures.
  const statesRef = useRef(states);
  statesRef.current = states;
  const [frozen, setFrozen] = useState(null);
  useEffect(() => {
    if (!rows) return;
    setFrozen(new Set(rows.map((r, k) => k).filter((k) => filter === 'all' || statesRef.current[k]?.key === filter)));
  }, [rows, filter]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (rows || []).map((r, k) => ({ r, k })).filter(({ r, k }) => {
      if (!frozen || !frozen.has(k)) return false;
      if (!q) return true;
      return `${r.code} ${r.description}`.toLowerCase().includes(q);
    });
  }, [rows, frozen, search]);

  const editable = (r) => !!r.code && r.product_found && r.spec?.kind !== 'enclosure';
  const visibleEditable = visible.filter(({ r }) => editable(r));
  const checkedCodes = visibleEditable.filter(({ r }) => checked[r.code]).map(({ r }) => r.code);
  const allChecked = visibleEditable.length > 0 && checkedCodes.length === visibleEditable.length;

  const setDraft = (row, patch) => setDrafts((cur) => {
    const d = cur[row.code] || draftFromSpec(row.spec);
    const next = { ...d, ...patch };
    // Porte ↔ fond: la profondeur n'est pas la même mesure (arrière de la porte / corps de la pièce)
    if (patch.place && (patch.place === 'door') !== (d.place === 'door')) next.d = f(row.spec?.[depthKey(patch.place)]);
    return { ...cur, [row.code]: next };
  });

  const applyBulk = () => {
    if (checkedCodes.length === 0) return;
    const set = new Set(checkedCodes);
    (rows || []).forEach((r) => { if (set.has(r.code)) setDraft(r, { place: bulkPlace }); });
    setChecked({});
  };

  const send = async (specs) => {
    const res = await fetch(`/api/panel-layouts/${layoutId}/materials`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ specs, user_id: userId }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) throw new Error([json.error, json.details].filter(Boolean).join(' — ') || 'Erreur');
    return json;
  };

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setMessage(null);
    try {
      const json = await send(payloads);
      const failed = new Set((json.errors || []).map((e) => e.code));
      // Les lignes refusées gardent leur saisie; les autres repartent de la fiche enregistrée
      applyRows(json.rows || [], new Set((json.rows || []).map((r) => r.code).filter((c) => !failed.has(c))));
      const summary = onApplied({ rows: json.rows || [], report: json.report, changedCodes: json.saved || [], addToPlan }) || {};
      onLibraryChanged();
      const parts = [];
      if ((json.saved || []).length) parts.push(`${json.saved.length} fiche${json.saved.length > 1 ? 's' : ''} enregistrée${json.saved.length > 1 ? 's' : ''}`);
      if (summary.added) parts.push(`${summary.added} pièce${summary.added > 1 ? 's' : ''} déposée${summary.added > 1 ? 's' : ''} dans la zone « à placer »`);
      if (summary.removed) parts.push(`${summary.removed} retirée${summary.removed > 1 ? 's' : ''} de la zone « à placer »`);
      if (summary.refreshed) parts.push(`${summary.refreshed} pièce${summary.refreshed > 1 ? 's' : ''} « à placer » refaite${summary.refreshed > 1 ? 's' : ''} aux nouvelles mesures`);
      if (parts.length === 0) parts.push('Rien à changer');
      const text = `${parts.join(', ')}.${json.warning ? ` ${json.warning}` : ''}`;
      if ((json.errors || []).length) {
        setMessage({ tone: 'red', text, errors: json.errors });
      } else {
        setMessage({ tone: 'green', text });
      }
    } catch (e) {
      setMessage({ tone: 'red', text: `Non enregistré: ${e.message}` });
    } finally {
      setSaving(false);
    }
  };

  const closeDetail = async () => {
    if (detailDirty && !window.confirm('La fiche a des modifications non enregistrées. Fermer sans enregistrer ?')) return;
    const code = detail.code;
    setDetailDirty(false);
    setDetail(null);
    // La fiche a pu changer: on relit, on recalcule le résumé et on met la zone « à placer » à jour
    try {
      const json = await send([]);
      applyRows(json.rows || [], new Set([code]));
      onApplied({ rows: json.rows || [], report: json.report, changedCodes: [code], addToPlan });
      onLibraryChanged();
    } catch (e) {
      setMessage({ tone: 'red', text: `Liste non rafraîchie: ${e.message}` });
    }
  };

  const unitLabel = unit === 'in' ? 'po' : 'mm';
  const FILTERS = [
    ['todo', `À classer (${counts.todo})`],
    ['missing', `Dimensions manquantes (${counts.missing})`],
    ['ready', `Prêtes (${counts.ready})`],
    ['all', `Toutes (${counts.all})`],
  ];

  return (
    <div className="fixed inset-0 z-[60] bg-black/50 flex items-stretch justify-center md:p-4" onClick={close}>
      <div
        className="w-full max-w-[1400px] bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 md:rounded-xl shadow-xl flex flex-col min-h-0"
        onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Matériel de la soumission"
      >
        {/* En-tête */}
        <div className="flex items-center gap-3 px-4 py-2 border-b border-gray-200 dark:border-gray-700 flex-shrink-0">
          <div className="flex-1 min-w-0">
            <div className="font-semibold">Matériel de la soumission {layout.submission_number || ''}</div>
            <div className="text-xs text-gray-600 dark:text-gray-300">
              Dites où va chaque produit et donnez ses mesures. C&apos;est enregistré dans la fiche du produit: à faire une seule fois par produit.
            </div>
          </div>
          <UnitToggle unit={unit} onChange={onUnitChange} />
          <button type="button" onClick={close} className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800" aria-label="Fermer"><X className="w-5 h-5" /></button>
        </div>

        {/* Filtres */}
        <div className="flex flex-wrap items-center gap-2 px-4 py-2 border-b border-gray-200 dark:border-gray-700 flex-shrink-0">
          {FILTERS.map(([id, label]) => (
            <button
              key={id} type="button" onClick={() => setFilter(id)} aria-pressed={filter === id}
              className={`min-h-[44px] px-3 rounded-lg text-sm font-medium border ${
                filter === id
                  ? 'bg-teal-600 border-teal-600 text-white'
                  : 'border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800'
              }`}
            >
              {label}
            </button>
          ))}
          <div className="relative flex-1 min-w-[12rem]">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="N° ou description"
              aria-label="Chercher dans le matériel" className={`${SELECT} pl-9`} {...CODE_ATTRS}
            />
          </div>
        </div>

        {/* Action sur les lignes cochées */}
        <div className="flex flex-wrap items-center gap-2 px-4 py-2 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 flex-shrink-0 text-sm">
          <span className="text-gray-700 dark:text-gray-200">
            {checkedCodes.length} ligne{checkedCodes.length > 1 ? 's' : ''} cochée{checkedCodes.length > 1 ? 's' : ''} →
          </span>
          <select value={bulkPlace} onChange={(e) => setBulkPlace(e.target.value)} className={SELECT_BASE} aria-label="Emplacement pour les lignes cochées">
            {PLACES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
          <button type="button" className={BTN} onClick={applyBulk} disabled={checkedCodes.length === 0}>Appliquer aux lignes cochées</button>
        </div>

        {/* Tableau */}
        <div className="flex-1 min-h-0 overflow-auto">
          {loadError && <p className="p-4 text-sm text-red-700 dark:text-red-400">{loadError}</p>}
          {!rows && !loadError && (
            <div className="p-8 flex items-center justify-center gap-2 text-sm text-gray-500 dark:text-gray-400"><Loader2 className="w-5 h-5 animate-spin" /> Chargement du matériel…</div>
          )}
          {rows && (
            <table className="w-full min-w-[1040px] text-sm border-separate border-spacing-0">
              <thead className="sticky top-0 z-10 bg-white dark:bg-gray-900">
                <tr className="text-left text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">
                  <th className="px-3 py-2 border-b border-gray-200 dark:border-gray-700 w-12">
                    <label className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center cursor-pointer" title="Tout cocher (lignes affichées)">
                      <input
                        type="checkbox" className={CHECK} checked={allChecked} aria-label="Tout cocher"
                        onChange={() => {
                          const next = { ...checked };
                          visibleEditable.forEach(({ r }) => { next[r.code] = !allChecked; });
                          setChecked(next);
                        }}
                      />
                    </label>
                  </th>
                  <th className="px-2 py-2 border-b border-gray-200 dark:border-gray-700">Produit</th>
                  <th className="px-2 py-2 border-b border-gray-200 dark:border-gray-700 w-48">Emplacement</th>
                  <th className="px-2 py-2 border-b border-gray-200 dark:border-gray-700 w-16 text-center">Ronde</th>
                  <th className="px-2 py-2 border-b border-gray-200 dark:border-gray-700 w-24 text-right">L ou Ø ({unitLabel})</th>
                  <th className="px-2 py-2 border-b border-gray-200 dark:border-gray-700 w-24 text-right">H ({unitLabel})</th>
                  <th className="px-2 py-2 border-b border-gray-200 dark:border-gray-700 w-24 text-right" title="Fond: profondeur de la pièce. Porte: ce qui dépasse à l'arrière de la porte.">P ({unitLabel})</th>
                  <th className="px-2 py-2 border-b border-gray-200 dark:border-gray-700 w-24 text-right" title="Espace libre à garder autour de la pièce (les 4 côtés). Par côté: bouton Détails.">Dégag. ({unitLabel})</th>
                  <th className="px-2 py-2 border-b border-gray-200 dark:border-gray-700 w-52">État</th>
                  <th className="px-2 py-2 border-b border-gray-200 dark:border-gray-700 w-24" />
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 && (
                  <tr><td colSpan={10} className="p-6 text-center text-gray-500 dark:text-gray-400">
                    {filter === 'todo' ? 'Tout est classé.' : 'Aucune ligne.'}
                  </td></tr>
                )}
                {visible.map(({ r, k }) => {
                  const d = drafts[r.code] || draftFromSpec(r.spec);
                  const st = states[k];
                  const can = editable(r);
                  const dims = can && WITH_DIMS.includes(d.place);
                  const repeated = !!r.spec?.is_repeated;
                  const plan = inPlan[r.code];
                  const want = repeated ? 1 : Math.min(r.quantity, MAX_PER_LINE);
                  const changed = can && !!payloadFor(r, d);
                  const cell = 'px-2 py-1.5 border-b border-gray-100 dark:border-gray-800 align-middle';
                  return (
                    <tr key={`${r.code}-${k}`} className={changed ? 'bg-teal-50/60 dark:bg-teal-950/30' : ''}>
                      <td className={`${cell} px-3`}>
                        {can && (
                          <label className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center cursor-pointer">
                            <input
                              type="checkbox" className={CHECK} checked={!!checked[r.code]} aria-label={`Cocher ${r.code}`}
                              onChange={() => setChecked((c) => ({ ...c, [r.code]: !c[r.code] }))}
                            />
                          </label>
                        )}
                      </td>
                      <td className={cell}>
                        <div><span className="font-mono font-semibold">{r.code || '—'}</span> <span className="text-xs text-gray-500 dark:text-gray-400">× {r.quantity}</span></div>
                        <div className="text-xs text-gray-600 dark:text-gray-300 max-w-[26rem] truncate" title={r.description}>{r.description}</div>
                      </td>
                      <td className={cell}>
                        {can ? (
                          <select
                            value={d.place} onChange={(e) => setDraft(r, { place: e.target.value })}
                            className={`${SELECT} ${d.place === 'none' ? 'border-red-400 dark:border-red-500' : ''}`} aria-label={`Emplacement de ${r.code}`}
                          >
                            {d.place === 'none' && <option value="none">— À classer —</option>}
                            {PLACES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                          </select>
                        ) : <span className="text-xs text-gray-500 dark:text-gray-400">—</span>}
                      </td>
                      <td className={`${cell} text-center`}>
                        {dims && !repeated && (
                          <label className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center cursor-pointer" title="Pièce ronde vue de face (bouton, voyant): un seul champ, le diamètre">
                            <input type="checkbox" className={CHECK} checked={d.round} aria-label={`${r.code} ronde`} onChange={() => setDraft(r, { round: !d.round })} />
                          </label>
                        )}
                      </td>
                      <td className={cell}>
                        <LengthCell
                          valueMm={d.w} unit={unit} disabled={!dims} row={k} col="w"
                          label={`${repeated ? 'Largeur par unité' : d.round ? 'Diamètre' : 'Largeur'} de ${r.code}`}
                          placeholder={repeated ? 'par unité' : d.round ? 'Ø' : ''}
                          onChangeMm={(v) => setDraft(r, { w: v })}
                        />
                      </td>
                      <td className={cell}>
                        <LengthCell
                          valueMm={d.h} unit={unit} disabled={!dims || (d.round && !repeated)} row={k} col="h"
                          label={`Hauteur de ${r.code}`} onChangeMm={(v) => setDraft(r, { h: v })}
                        />
                      </td>
                      <td className={cell}>
                        <LengthCell
                          valueMm={d.d} unit={unit} disabled={!dims} row={k} col="d"
                          label={`Profondeur de ${r.code}`} placeholder={d.place === 'door' ? 'arrière' : ''}
                          onChangeMm={(v) => setDraft(r, { d: v })}
                        />
                      </td>
                      <td className={cell}>
                        <LengthCell
                          valueMm={d.clr} unit={unit} disabled={!dims || d.place === 'door'} row={k} col="c"
                          label={`Dégagement de ${r.code}`} placeholder={d.clrMixed && !d.clrTouched ? 'par côté' : '0'}
                          onChangeMm={(v) => setDraft(r, { clr: v, clrTouched: true })}
                        />
                      </td>
                      <td className={cell}>
                        <div className={`text-xs font-medium ${TONES[st.tone]}`}>{st.label}</div>
                        {(plan || (st.key === 'ready' && can)) && (
                          <div className="text-[11px] text-gray-500 dark:text-gray-400">
                            {plan ? `${plan.total} sur ${want} dans le plan${plan.placed ? ` (${plan.placed} placée${plan.placed > 1 ? 's' : ''})` : ''}` : `0 sur ${want} dans le plan`}
                          </div>
                        )}
                        {changed && <div className="text-[11px] text-teal-700 dark:text-teal-300">Modifiée, à enregistrer</div>}
                      </td>
                      <td className={cell}>
                        {r.code && r.product_found && (
                          <button
                            type="button" className={BTN} disabled={changed}
                            title={changed ? 'Enregistrez d\'abord cette ligne' : 'Fiche complète: dégagements par côté, chaleur, pièce répétée, photos'}
                            onClick={() => setDetail({ code: r.code, description: r.description })}
                          >
                            <FileText className="w-4 h-4" /> Détails
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Message + pied */}
        {message && (
          <div className={`px-4 py-2 text-sm border-t flex-shrink-0 ${message.tone === 'red' ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-800 dark:text-red-200' : 'bg-green-50 dark:bg-green-950/40 border-green-200 dark:border-green-900 text-green-800 dark:text-green-200'}`}>
            <div className="flex items-start gap-2">
              {message.tone === 'red' ? <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" /> : <Check className="w-4 h-4 mt-0.5 flex-shrink-0" />}
              <div className="flex-1">
                {message.text}
                {message.errors && (
                  <ul className="mt-1 list-disc pl-5">
                    {message.errors.map((e) => <li key={e.code}><span className="font-mono">{e.code}</span>: {e.error}</li>)}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3 px-4 py-2 border-t border-gray-200 dark:border-gray-700 flex-shrink-0">
          <label className="flex-1 min-w-[16rem] min-h-[44px] inline-flex items-center gap-2 text-sm cursor-pointer">
            <input type="checkbox" className={CHECK} checked={addToPlan} onChange={() => setAddToPlan((v) => !v)} />
            <span>
              Déposer les pièces prêtes dans la zone « à placer »
              <span className="block text-[11px] text-gray-500 dark:text-gray-400">Selon les quantités de la soumission. Les pièces déjà placées sur le plan ne bougent pas.</span>
            </span>
          </label>
          {counts.todo > 0 && <span className="text-sm text-red-700 dark:text-red-400">{counts.todo} à classer</span>}
          <button type="button" className={BTN} onClick={close} disabled={saving}>Fermer</button>
          <button
            type="button" onClick={save} disabled={saving || !rows || (!dirty && !addToPlan)}
            className="min-h-[44px] px-4 inline-flex items-center justify-center gap-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold disabled:opacity-50"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {dirty ? `Enregistrer (${dirty})` : 'Mettre la zone « à placer » à jour'}
          </button>
        </div>
      </div>

      {/* Fiche complète d'un produit */}
      {detail && (
        <div className="fixed inset-0 z-[70] bg-black/50 flex justify-end" onClick={(e) => { e.stopPropagation(); closeDetail(); }}>
          <div className="w-full max-w-xl h-full bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 shadow-xl flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start gap-3 px-5 py-3 border-b border-gray-200 dark:border-gray-700 flex-shrink-0">
              <div className="flex-1 min-w-0">
                <div className="font-mono font-semibold">{detail.code}</div>
                <div className="text-xs text-gray-600 dark:text-gray-300 truncate">{detail.description}</div>
              </div>
              <button type="button" onClick={closeDetail} className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800" aria-label="Fermer"><X className="w-5 h-5" /></button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-5">
              <PanelSpecPanel
                key={detail.code} productCode={detail.code} productDescription={detail.description}
                userId={userId} onDirtyChange={setDetailDirty} onSaved={() => {}}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
