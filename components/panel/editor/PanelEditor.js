/**
 * @file components/panel/editor/PanelEditor.js
 * @description Panneau virtuel — éditeur de disposition PLEIN ÉCRAN (100 % de la fenêtre,
 *              aucun défilement de page; seul le panneau de droite défile).
 *              - Charge la disposition (/api/panel-layouts/[id]) et la bibliothèque des
 *                fiches actives (/api/panel-specs?mode=library)
 *              - PLUSIEURS BOÎTIERS côte à côte (panneau principal + panneau HMI, panneaux
 *                jumelés): chaque boîtier a son fond, sa porte, son orientation, son boîtier
 *                retenu; les pièces se glissent d'un fond à l'autre; les calculs (conflits, fond
 *                requis, profondeur, chaleur, boîtiers suggérés) se font boîtier par boîtier
 *                (lib/panel/boxes.ts). Un seul boîtier: l'éditeur est identique à avant
 *              - État des pièces + historique annuler / rétablir (Ctrl+Z / Ctrl+Y)
 *              - Sauvegarde automatique (1,5 s après le dernier changement) + indicateur;
 *                avertit avant de quitter si un changement n'est pas encore enregistré
 *              - Raccourcis: flèches 1 mm (Maj: 10 mm), Suppr, Ctrl+D dupliquer, R pivoter,
 *                Ctrl+A tout sélectionner, Échap désélectionner
 *              - Une pièce qui ne touche aucun fond est « à placer » (zone à droite du DERNIER
 *                boîtier): elle ne compte ni dans les conflits ni dans le calcul du boîtier
 *              - Tous les calculs viennent de lib/panel/layout.ts et boxes.ts (modules purs, testés)
 *              Desktop d'abord; utilisable au doigt sur tablette (glisser, pincer).
 * @version 1.6.1
 * @date 2026-12-22
 * @changelog
 *   1.6.1 - reapplyEnclosurePlate(): « Reprendre le fond de la fiche » quand le fond du boîtier actif diffère
 *           du fond de panneau de sa fiche (boîtiers ajoutés avant le correctif de layout.ts 1.4.1)
 *   1.6.0 - Plusieurs boîtiers par disposition: boîtier actif, calculs par boîtier, pièce réaffectée au boîtier
 *           où on la dépose, « + Boîtier » / « Retirer », zone « à placer » qui suit le dernier boîtier
 *   1.5.0 - Photos de face des fiches dessinées sur le plan (bouton « Photos » pour revenir aux rectangles, choix
 *           gardé dans le navigateur); bibliothèque relue aux 45 min (URL de photos valides 1 h)
 *   1.4.0 - Changement de boîtier / de fond: la disposition reste D'UN BLOC sur le nouveau fond (glissée au
 *           besoin, jamais éparpillée); une pièce qui dépasse d'un fond trop petit garde sa place dans le bloc
 *           et revient sur le fond dès qu'on reprend un boîtier assez grand; avis quand des pièces dépassent.
 *           Boîtier à 2 portes (door_count): séparation des portes sur le fond et sur la porte, conflit si une
 *           pièce de porte est à cheval dessus
 *   1.3.0 - Écran « Matériel de la soumission » (bouton « Matériel »): classer les lignes de la soumission et
 *           saisir leurs dimensions sans quitter l'éditeur; les pièces prêtes sont déposées dans la zone
 *           « à placer » en une seule étape (syncFromMaterials)
 *   1.2.0 - Menu « Document »: PDF (plans lettre ou 11 × 17), approuver / brouillon, versions (restaurer),
 *           envoyer le boîtier à la soumission; une disposition approuvée qu'on modifie redevient brouillon (PR 4)
 *   1.1.0 - Vue « Porte » (bascule Fond | Porte): pièces de porte placées à l'échelle devant le fond en
 *           filigrane, alerte de profondeur; orientation du boîtier (debout / couché gauche / couché droit)
 *           et côté de la charnière; la profondeur requise tient compte des pièces de porte (PR 3)
 *   1.0.0 - Version initiale (Panneau virtuel PR 2)
 */
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { ClipboardList, ArrowLeft, Undo2, Redo2, Maximize, Loader2, Check, AlertTriangle, PanelRightClose, PanelRightOpen, MousePointerClick, Image as ImageIcon } from 'lucide-react';
import PanelCanvas from './PanelCanvas';
import EditorSidePanel from './EditorSidePanel';
import EditorDocumentMenu from './EditorDocumentMenu';
import MaterialPrepModal from './MaterialPrepModal';
import { supabase } from '../../../lib/supabase';
import { usePanelUnit, UnitToggle } from '../usePanelUnit';
import {
  findConflicts, requiredPlate, requiredDepth, heatLoad, suggestEnclosures, fitPlate, snapToRail,
  alignItems, distributeItems, itemBox, overlaps, snap,
  doorGeometry, findDoorConflicts, doorRearDepth, enclosureAsInstalled, isLaidDown,
  boundingBox, keepOnPlate,
} from '../../../lib/panel/layout';
import {
  MAIN_BOX, MAX_BOXES, boxesOf, boxIdOf, patchForBox, boxFrames, frameOf, lastFrame, frameAt, toWorld, originFor,
  reassignByPosition, pendingIdsOf, pendingStrip, movePendingToFrame, newBox, newBoxId, boxTitle,
} from '../../../lib/panel/boxes';
import { itemFromSpec, doorItemFromSpec, isSpecPlaceable, isDoorSpec, newRail, newDuct, newFreePiece, newDoorPiece, newId } from '../../../lib/panel/items';
import { formatLength } from '../../../lib/panel/specs';

const n = (v, fallback = 0) => {
  const x = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(x) ? x : fallback;
};
const r1 = (v) => Math.round(v * 10) / 10;
const SAVE_DELAY = 1500;
const HISTORY_MAX = 100;
const isTyping = (t) => t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
const withBox = (item, boxId) => ({ ...item, box: boxId === MAIN_BOX ? undefined : boxId });

/** Fusionne les rapports de conflits de tous les boîtiers (messages préfixés s'il y a plus d'un boîtier). */
function mergeReports(perBox, key) {
  const bad = new Set();
  const badClearance = new Set();
  const messages = [];
  perBox.forEach((b) => {
    const rep = b[key];
    rep.bad.forEach((id) => bad.add(id));
    rep.badClearance.forEach((id) => badClearance.add(id));
    rep.messages.forEach((m) => messages.push(perBox.length > 1 ? `${boxTitle(b.frame.box, b.frame.index)}: ${m}` : m));
  });
  return { bad, badClearance, messages, conflicts: perBox.flatMap((b) => b[key].conflicts) };
}

export default function PanelEditor({ layoutId }) {
  const [unit, setUnit] = usePanelUnit();
  const [layout, setLayout] = useState(null);   // réglages (tout sauf items)
  const [items, setItems] = useState([]);
  const [library, setLibrary] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [multiMode, setMultiMode] = useState(false);
  const [activeBoxId, setActiveBoxId] = useState(MAIN_BOX); // boîtier dont le panneau de droite montre les réglages
  const [showPhotos, setShowPhotos] = useState(true); // photos de face sur le plan (choix gardé dans le navigateur)
  useEffect(() => {
    try { if (window.localStorage.getItem('panel-show-photos') === '0') setShowPhotos(false); } catch (e) { /* stockage indisponible */ }
  }, []);
  const togglePhotos = () => setShowPhotos((v) => {
    try { window.localStorage.setItem('panel-show-photos', v ? '0' : '1'); } catch (e) { /* stockage indisponible */ }
    return !v;
  });
  const [view, setView] = useState('plate'); // 'plate' (fond de panneau) | 'door' (porte)
  const [panelOpen, setPanelOpen] = useState(true);
  const [saveState, setSaveState] = useState('saved'); // 'saved' | 'dirty' | 'saving' | 'error' | 'conflict'
  const [saveError, setSaveError] = useState('');
  const [userId, setUserId] = useState(null);
  const [, forceHistory] = useState(0);
  const [notice, setNotice] = useState('');
  const [pdfBusy, setPdfBusy] = useState(false);
  const [prepOpen, setPrepOpen] = useState(false);

  const canvasRef = useRef(null);
  const stateRef = useRef({ layout: null, items: [] });
  stateRef.current = { layout, items };
  const undoStack = useRef([]);
  const redoStack = useRef([]);
  const lastTag = useRef({ tag: null, at: 0 });
  const versionRef = useRef(1);
  const dirtyCount = useRef(0);
  const savedCount = useRef(0);
  const saving = useRef(false);
  const timer = useRef(null);
  const blocked = useRef(false); // conflit de version: plus aucune écriture

  // ----- Chargement -----
  const loadLibrary = useCallback(async () => {
    try {
      const res = await fetch('/api/panel-specs?mode=library');
      const json = await res.json();
      if (res.ok && json.success) setLibrary(json.data || []);
    } catch (e) {
      console.error('Bibliothèque Panneau virtuel:', e);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/panel-layouts/${layoutId}`);
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error(json.error || 'Erreur de chargement');
        if (cancelled) return;
        const { items: loaded, ...rest } = json.data;
        versionRef.current = rest.version;
        setItems(Array.isArray(loaded) ? loaded : []);
        setLayout(rest);
      } catch (e) {
        if (!cancelled) setLoadError(e.message);
      }
    })();
    loadLibrary();
    // Les URL des photos sont valides 1 h: la bibliothèque est relue avant leur échéance
    const refresh = setInterval(loadLibrary, 45 * 60 * 1000);
    supabase.auth.getUser().then(({ data }) => { if (data?.user) setUserId(data.user.id); }).catch(() => {});
    return () => { cancelled = true; clearInterval(refresh); };
  }, [layoutId, loadLibrary]);

  // ----- Sauvegarde automatique -----
  const doSave = useCallback(async () => {
    if (saving.current || blocked.current) return false;
    const { layout: l, items: its } = stateRef.current;
    if (!l) return false;
    saving.current = true;
    const snapshot = dirtyCount.current;
    setSaveState('saving');
    try {
      const { id, created_at, updated_at, user_id, version, import_report, ...fields } = l;
      const res = await fetch(`/api/panel-layouts/${layoutId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...fields, boxes: Array.isArray(fields.boxes) ? fields.boxes : [], items: its, version: versionRef.current }),
      });
      const json = await res.json();
      if (res.status === 409) {
        blocked.current = true;
        setSaveError(json.error);
        setSaveState('conflict');
        return false;
      }
      if (!res.ok || !json.success) throw new Error([json.error, json.details].filter(Boolean).join(' — ') || 'Erreur');
      versionRef.current = json.data.version;
      savedCount.current = snapshot;
      setLayout((cur) => (cur ? { ...cur, version: json.data.version } : cur));
      setSaveError('');
      if (json.warning) setNotice(json.warning);
      if (dirtyCount.current === snapshot) setSaveState('saved');
      else { setSaveState('dirty'); timer.current = setTimeout(doSave, SAVE_DELAY); }
      return true;
    } catch (e) {
      setSaveError(e.message);
      setSaveState('error');
      return false;
    } finally {
      saving.current = false;
    }
  }, [layoutId]);

  const markDirty = useCallback(() => {
    if (blocked.current) return;
    dirtyCount.current += 1;
    setSaveState((s) => (s === 'saving' ? s : 'dirty'));
    clearTimeout(timer.current);
    timer.current = setTimeout(doSave, SAVE_DELAY);
  }, [doSave]);

  useEffect(() => () => clearTimeout(timer.current), []);

  /** Attend que tout soit enregistré (versions, envoi à la soumission). false = échec. */
  const ensureSaved = useCallback(async () => {
    for (let attempt = 0; attempt < 4; attempt++) {
      clearTimeout(timer.current);
      for (let k = 0; k < 60 && saving.current; k++) await new Promise((r) => setTimeout(r, 150));
      if (dirtyCount.current === savedCount.current) return true;
      // Laisse React publier le dernier état avant de l'envoyer
      await new Promise((r) => setTimeout(r, 30));
      if (!(await doSave()) && !saving.current) return false;
    }
    return dirtyCount.current === savedCount.current;
  }, [doSave]);

  useEffect(() => {
    if (saveState === 'saved') return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [saveState]);

  // ----- Modifications + historique -----
  /**
   * change({ items?, layout? }, tag?): applique un changement et l'empile dans l'historique.
   * Deux changements de même `tag` à moins d'une seconde (frappe dans un champ, flèches)
   * ne font qu'une seule étape d'annulation.
   */
  const change = useCallback((next, tag = null) => {
    const cur = stateRef.current;
    const now = Date.now();
    const coalesce = tag && lastTag.current.tag === tag && now - lastTag.current.at < 1000;
    if (!coalesce) {
      undoStack.current.push({ items: cur.items, layout: cur.layout });
      if (undoStack.current.length > HISTORY_MAX) undoStack.current.shift();
    }
    redoStack.current = [];
    lastTag.current = { tag, at: now };
    // Une disposition approuvée qu'on modifie redevient un brouillon (la version approuvée reste dans l'historique)
    const reopened = cur.layout?.status === 'approved' && !(next.layout && next.layout.status);
    if (reopened) setNotice('Disposition modifiée: elle repasse en brouillon. La version approuvée reste dans « Document → Versions ».');
    if (next.items) setItems(next.items);
    if (next.layout || reopened) setLayout({ ...cur.layout, ...(next.layout || {}), ...(reopened ? { status: 'draft' } : {}) });
    forceHistory((v) => v + 1);
    markDirty();
  }, [markDirty]);

  const restore = (from, to) => {
    const snapshot = from.current.pop();
    if (!snapshot) return;
    const cur = stateRef.current;
    to.current.push({ items: cur.items, layout: cur.layout });
    lastTag.current = { tag: null, at: 0 };
    setItems(snapshot.items);
    // Seuls les fonds et les boîtiers reviennent en arrière; le nom, les réglages et le statut restent
    setLayout({
      ...cur.layout,
      plate_width_mm: snapshot.layout.plate_width_mm,
      plate_height_mm: snapshot.layout.plate_height_mm,
      enclosure_code: snapshot.layout.enclosure_code,
      orientation: snapshot.layout.orientation,
      boxes: snapshot.layout.boxes,
    });
    setSelectedIds((ids) => ids.filter((id) => snapshot.items.some((i) => i.id === id)));
    forceHistory((v) => v + 1);
    markDirty();
  };
  const undo = () => restore(undoStack, redoStack);
  const redo = () => restore(redoStack, undoStack);

  // ----- Dérivés -----
  // Photo de face par code produit (dessinée sur le plan)
  const frontPhotos = useMemo(() => {
    const map = {};
    library.forEach((s) => { if (s.photo_front_url) map[s.product_code] = s.photo_front_url; });
    return map;
  }, [library]);
  const hasPhotos = Object.keys(frontPhotos).length > 0;
  const plateItemsAll = useMemo(() => items.filter((i) => i.zone !== 'door'), [items]);
  const doorItemsAll = useMemo(() => items.filter((i) => i.zone === 'door'), [items]);

  // Boîtiers de la disposition, côte à côte, avec leur boîtier retenu tel qu'installé
  const findEnclosure = useCallback(
    (code) => library.find((s) => s.kind === 'enclosure' && s.product_code === code) || null,
    [library]
  );
  const boxes = useMemo(() => boxesOf(layout), [layout]);
  const frames = useMemo(() => boxFrames(boxes, findEnclosure), [boxes, findEnclosure]);
  const activeFrame = frameOf(frames, activeBoxId) || frames[0];
  useEffect(() => { if (!frameOf(frames, activeBoxId)) setActiveBoxId(MAIN_BOX); }, [frames, activeBoxId]);

  // Calculs boîtier par boîtier (conflits, fond requis, profondeur, chaleur, boîtiers suggérés)
  const perBox = useMemo(() => {
    const enclosures = library.filter((s) => s.kind === 'enclosure');
    const space = layout ? { w: n(layout.avail_width_mm), h: n(layout.avail_height_mm), d: n(layout.avail_depth_mm) } : {};
    return frames.map((frame) => {
      const mine = items.filter((i) => boxIdOf(i) === frame.box.id);
      const pending = new Set(pendingIdsOf(frame, mine));
      const placed = mine.filter((i) => i.zone !== 'door' && !pending.has(i.id));
      const doorPlaced = mine.filter((i) => i.zone === 'door' && !pending.has(i.id));
      const report = findConflicts(placed, frame.plate);
      const doorReport = findDoorConflicts(doorPlaced, placed, frame.door, frame.usableDepth, frame.seam);
      let result = null;
      if (layout) {
        const need = requiredPlate(placed, n(layout.margin_mm, 15), n(layout.spare_percent));
        const doorRear = Math.max(n(frame.box.door_rear_depth_mm), doorRearDepth(doorPlaced));
        const depth = requiredDepth(placed, doorRear);
        const heat = heatLoad(placed);
        const suggestions = need
          ? suggestEnclosures(enclosures, need, depth, space)
          : { fits: [], rejected: [], incomplete: enclosures.filter((e) => e.status === 'missing') };
        result = { need, depth, doorRear, heat, suggestions, enclosureCount: enclosures.length };
      }
      return {
        frame, items: mine, placed, doorPlaced, report, doorReport, result,
        pendingIds: [...pending],
        platePendingIds: mine.filter((i) => i.zone !== 'door' && pending.has(i.id)).map((i) => i.id),
        doorPendingIds: mine.filter((i) => i.zone === 'door' && pending.has(i.id)).map((i) => i.id),
      };
    });
  }, [frames, items, layout, library]);
  const active = perBox.find((b) => b.frame.box.id === activeFrame.box.id) || perBox[0];

  // Vue d'ensemble: pièces « à placer » et conflits de tous les boîtiers
  const platePendingIds = useMemo(() => perBox.flatMap((b) => b.platePendingIds), [perBox]);
  const doorPendingIds = useMemo(() => perBox.flatMap((b) => b.doorPendingIds), [perBox]);
  const pendingIds = useMemo(() => [...platePendingIds, ...doorPendingIds], [platePendingIds, doorPendingIds]);
  const report = useMemo(() => mergeReports(perBox, 'report'), [perBox]);
  const doorReport = useMemo(() => mergeReports(perBox, 'doorReport'), [perBox]);

  // Boîtier actif (panneau de droite, bandeau « Fond requis »)
  const { plate, door, enclosure, installed, usableDepth } = activeFrame;
  const placed = active.placed;
  const result = active.result;

  const viewRef = useRef(view);
  viewRef.current = view;
  const framesRef = useRef(frames);
  framesRef.current = frames;
  const activeBoxRef = useRef(activeBoxId);
  activeBoxRef.current = activeFrame.box.id;
  const findEnclosureRef = useRef(findEnclosure);
  findEnclosureRef.current = findEnclosure;

  // ----- Actions sur les pièces -----
  /**
   * Change la taille du fond d'UN boîtier (et, au besoin, son boîtier retenu / son orientation).
   * - La DISPOSITION de ce boîtier (tout ce qui est placé sur son fond) reste d'un bloc: si elle ne tient
   *   plus à sa place sur le nouveau fond, on la glisse juste assez; les pièces ne bougent jamais entre elles.
   * - Fond trop petit: le bloc est calé en haut à gauche et le reste dépasse. Une pièce complètement
   *   sortie reste dans le bloc (ejectedRef): elle revient sur le fond dès qu'il est assez grand.
   * - Les pièces « à placer » (jamais placées) restent à droite ou sous le fond, hors du bloc.
   * - La porte change avec le boîtier: les pièces de porte déjà placées restent devant les
   *   mêmes pièces du fond; celles « à placer » suivent le bord droit de la porte.
   * Les pièces des autres boîtiers ne sont pas touchées.
   */
  const setPlate = useCallback((w, h, extraBox = {}, nextItems = null, boxId = null) => {
    const cur = stateRef.current;
    const id = boxId || activeBoxRef.current;
    const oldFrame = frameOf(framesRef.current, id);
    if (!oldFrame) return;
    const oldW = oldFrame.plate.w;
    const oldH = oldFrame.plate.h;
    const nextBox = { ...oldFrame.box, ...extraBox };
    const nextEnclosure = nextBox.enclosure_code ? findEnclosureRef.current(nextBox.enclosure_code) : null;
    const oldDoor = oldFrame.door;
    const newDoor = doorGeometry({ w, h }, nextEnclosure ? enclosureAsInstalled(nextEnclosure, nextBox.orientation).ext : null);
    const pending = pendingIdsRef.current;
    const ejected = ejectedRef.current;
    const source = nextItems || cur.items;
    const mineId = (i) => boxIdOf(i) === id;
    const inBlock = (i) => mineId(i) && i.zone !== 'door' && (!pending.has(i.id) || ejected.has(i.id));
    const bb = boundingBox(source.filter(inBlock));
    // « Ajuster le fond aux pièces » (nextItems) a déjà replacé le bloc
    const shift = bb && !nextItems ? keepOnPlate(bb, { w, h }) : { dx: 0, dy: 0 };
    // Zone « à placer »: suit le bord du fond, et reste à l'écart de ce qui dépasse
    const right = Math.max(w, bb ? bb.x1 + shift.dx : 0);
    const bottom = Math.max(h, bb ? bb.y1 + shift.dy : 0);
    const loose = source.filter((i) => mineId(i) && i.zone !== 'door' && !inBlock(i));
    const atRight = loose.filter((i) => i.x >= oldW);
    const below = loose.filter((i) => i.x < oldW && i.y >= oldH);
    let pdx = w - oldW;
    if (atRight.length) pdx = Math.max(pdx, right + 20 - Math.min(...atRight.map((i) => i.x)));
    let pdy = h - oldH;
    if (below.length) pdy = Math.max(pdy, bottom + 20 - Math.min(...below.map((i) => i.y)));
    const rightIds = new Set(atRight.map((i) => i.id));
    const belowIds = new Set(below.map((i) => i.id));
    const moved = source.map((i) => {
      if (!mineId(i)) return i;
      if (i.zone === 'door') {
        if (!pending.has(i.id)) return { ...i, x: r1(i.x + newDoor.plateX - oldDoor.plateX + shift.dx), y: r1(i.y + newDoor.plateY - oldDoor.plateY + shift.dy) };
        return i.x >= oldDoor.w ? { ...i, x: r1(i.x + newDoor.w - oldDoor.w) } : i;
      }
      if (inBlock(i)) return shift.dx || shift.dy ? { ...i, x: r1(i.x + shift.dx), y: r1(i.y + shift.dy) } : i;
      if (rightIds.has(i.id)) return { ...i, x: r1(i.x + pdx) };
      if (belowIds.has(i.id)) return { ...i, y: r1(i.y + pdy) };
      return i;
    });
    // Ce qui dépasse du nouveau fond: on s'en souvient, pour ne pas le confondre avec la zone « à placer »
    const plateBox = { x: 0, y: 0, w, h };
    const out = new Set(ejected);
    let overflow = 0;
    moved.forEach((i) => {
      if (!mineId(i)) return;
      out.delete(i.id);
      if (!inBlock(i)) return;
      const b = itemBox(i);
      if (!overlaps(b, plateBox)) out.add(i.id);
      if (b.x < -0.05 || b.y < -0.05 || b.x + b.w > w + 0.05 || b.y + b.h > h + 0.05) overflow += 1;
    });
    ejectedRef.current = out;
    change({ items: moved, layout: patchForBox(cur.layout, id, { plate_width_mm: w, plate_height_mm: h, ...extraBox }) }, 'plate');
    if (overflow > 0) {
      setNotice(`Ce fond est plus petit que ta disposition: ${overflow} pièce${overflow > 1 ? 's dépassent' : ' dépasse'}. `
        + 'Rien n\'est déplacé dans la disposition: reprends un boîtier plus grand (ou Ctrl+Z) et tout revient sur le fond.');
    } else {
      setNotice((cur0) => (cur0.startsWith('Ce fond est plus petit') ? '' : cur0));
    }
  }, [change]);
  // Pièces sorties du fond par un changement de boîtier (mémoire de la séance, pas enregistrée)
  const ejectedRef = useRef(new Set());
  const pendingIdsRef = useRef(new Set());
  pendingIdsRef.current = new Set(pendingIds);

  const updateItems = useCallback((ids, patch, tag) => {
    const set = new Set(ids);
    change({ items: stateRef.current.items.map((i) => (set.has(i.id) ? { ...i, ...(typeof patch === 'function' ? patch(i) : patch) } : i)) }, tag);
  }, [change]);

  /** Aimantation au rail: seulement les rails du MÊME boîtier (les x / y sont dans le repère du boîtier). */
  const railSnapped = (item, all) => {
    const s = snapToRail(item, all.filter((x) => boxIdOf(x) === boxIdOf(item)));
    return s ? { ...item, x: s.x, y: s.y } : item;
  };

  const moveItems = useCallback((ids, dx, dy, { railSnap = true, tag = null } = {}) => {
    if (!dx && !dy) return;
    const set = new Set(ids);
    // Une pièce que l'utilisateur déplace lui-même n'est plus « sortie par un changement de boîtier »
    ids.forEach((id) => ejectedRef.current.delete(id));
    let next = stateRef.current.items.map((i) => (set.has(i.id)
      ? { ...i, x: r1(i.x + dx), y: r1(i.y + dy) } : i));
    // Déposée sur un autre fond: la pièce change de boîtier (ses x / y suivent), sans bouger à l'écran
    next = reassignByPosition(next, ids, framesRef.current);
    if (railSnap) next = next.map((i) => (set.has(i.id) ? railSnapped(i, next) : i));
    change({ items: next }, tag);
  }, [change]);

  /** Envoie des pièces dans un autre boîtier (même position dans le repère de ce boîtier). */
  const moveToBox = useCallback((ids, boxId) => {
    const set = new Set(ids);
    change({ items: stateRef.current.items.map((i) => (set.has(i.id) ? withBox(i, boxId) : i)) });
    setActiveBoxId(boxId);
  }, [change]);

  const addItem = useCallback((item) => {
    change({ items: [...stateRef.current.items, item] });
    setSelectedIds([item.id]);
  }, [change]);

  /** Point de dépôt (repère commun) et boîtier visé: sous le point, sinon le boîtier actif. */
  const dropTarget = (zone, x = null, y = null) => {
    const c = x == null ? (canvasRef.current?.viewCenter() || { x: 30, y: 30 }) : { x, y };
    const frame = frameAt(framesRef.current, zone, c) || frameOf(framesRef.current, activeBoxRef.current) || framesRef.current[0];
    const o = originFor(frame, zone);
    return { frame, local: { x: c.x - o.x, y: c.y - o.y } };
  };

  const addFromSpec = useCallback((spec, x, y, quantity) => {
    const step = n(stateRef.current.layout?.snap_mm, 5);
    if (spec.mounting === 'door') {
      // Pièce de porte: va sur la porte du boîtier visé (au centre de la vue si on y est déjà, sinon au centre de la porte)
      const item = doorItemFromSpec(spec, { description: spec.description });
      const onDoor = viewRef.current === 'door';
      const { frame, local } = onDoor ? dropTarget('door', x, y) : { frame: frameOf(framesRef.current, activeBoxRef.current) || framesRef.current[0], local: null };
      const c = local
        ? (x != null ? { x: local.x + item.w / 2, y: local.y + item.h / 2 } : local)
        : { x: frame.door.w / 2, y: frame.door.h / 2 };
      addItem(withBox({ ...item, x: snap(c.x - item.w / 2, step), y: snap(c.y - item.h / 2, step) }, frame.box.id));
      setActiveBoxId(frame.box.id);
      setView('door');
      return;
    }
    if (viewRef.current === 'door') setView('plate');
    const { frame, local } = dropTarget('plate', x, y);
    const item = itemFromSpec(spec, { description: spec.description, quantity });
    const placedItem = withBox({ ...item, x: snap(local.x - (x == null ? item.w / 2 : 0), step), y: snap(local.y - (x == null ? item.h / 2 : 0), step) }, frame.box.id);
    addItem(railSnapped(placedItem, stateRef.current.items));
    setActiveBoxId(frame.box.id);
  }, [addItem]);

  /** Ajoute `count` exemplaires d'une fiche dans la zone « à placer » (à droite du dernier boîtier). */
  const addManyFromSpec = useCallback((spec, count, quantity) => {
    const cur = stateRef.current;
    const isDoor = spec.mounting === 'door';
    const last = lastFrame(framesRef.current);
    const existing = cur.items.filter((i) => boxIdOf(i) === last.box.id && pendingIdsRef.current.has(i.id));
    const made = [];
    for (let k = 0; k < Math.max(1, count); k++) {
      made.push(isDoor
        ? doorItemFromSpec(spec, { description: spec.description })
        : itemFromSpec(spec, { description: spec.description, quantity }));
    }
    const added = pendingStrip(last, isDoor ? 'door' : 'plate', existing, made);
    setView(isDoor ? 'door' : 'plate');
    change({ items: [...cur.items, ...added] });
    setSelectedIds(added.map((a) => a.id));
    setTimeout(() => canvasRef.current?.fit(), 150);
  }, [change]);

  /**
   * Après l'écran « Matériel de la soumission »: met la zone « à placer » d'accord avec les fiches.
   * - Les pièces PAS ENCORE PLACÉES des codes modifiés sont refaites (nouvelles mesures);
   * - les pièces prêtes qui manquent (selon les quantités de la soumission) sont ajoutées,
   *   à droite du fond ou de la porte du dernier boîtier;
   * - une pièce déjà placée sur le plan n'est jamais touchée.
   * Une seule étape d'annulation. Renvoie { added, removed }.
   */
  const syncFromMaterials = useCallback(({ rows, report: rep, changedCodes, addToPlan }) => {
    const cur = stateRef.current;
    const pending = pendingIdsRef.current;
    const rebuild = new Set(changedCodes || []);
    const kept = cur.items.filter((i) => !(i.kind === 'component' && i.product_id && rebuild.has(i.product_id) && pending.has(i.id)));
    const removedItems = cur.items.length - kept.length;
    const have = {};
    kept.forEach((i) => {
      if (i.kind !== 'component' || !i.product_id) return;
      const key = `${i.zone === 'door' ? 'd' : 'p'}:${i.product_id}`;
      have[key] = (have[key] || 0) + 1;
    });
    const last = lastFrame(framesRef.current);
    const existing = kept.filter((i) => boxIdOf(i) === last.box.id && pending.has(i.id));
    const toAdd = { plate: [], door: [] };
    (rows || []).forEach((row) => {
      const spec = row.spec;
      if (!row.code || !spec) return;
      if (!addToPlan && !rebuild.has(row.code)) return;
      const isDoor = isDoorSpec(spec);
      if (!isDoor && !isSpecPlaceable(spec)) return;
      const key = isDoor ? 'd' : 'p';
      const want = !isDoor && spec.is_repeated ? 1 : Math.min(row.quantity, 60);
      // Sans « déposer les pièces prêtes »: on ne refait que ce qu'on vient de retirer
      const missing = want - (have[`${key}:${row.code}`] || 0);
      for (let k = 0; k < missing; k++) {
        toAdd[isDoor ? 'door' : 'plate'].push(isDoor
          ? doorItemFromSpec(spec, { description: row.description })
          : itemFromSpec(spec, { description: row.description, quantity: row.quantity }));
      }
    });
    const added = [
      ...pendingStrip(last, 'plate', existing, toAdd.plate),
      ...pendingStrip(last, 'door', existing, toAdd.door),
    ];
    if (removedItems > 0 || added.length > 0) {
      change({ items: [...kept, ...added] });
      setSelectedIds(added.filter((a) => (a.zone === 'door') === (viewRef.current === 'door')).map((a) => a.id));
      setTimeout(() => canvasRef.current?.fit(), 150);
    }
    if (rep) setLayout((l) => (l ? { ...l, import_report: rep } : l));
    // Net: une pièce refaite avec ses nouvelles mesures ne compte ni comme ajoutée ni comme retirée
    const net = added.length - removedItems;
    return { added: Math.max(0, net), removed: Math.max(0, -net), refreshed: Math.min(added.length, removedItems) };
  }, [change]);

  const addBasic = useCallback((type) => {
    const zone = type === 'door-free' ? 'door' : 'plate';
    const { frame, local } = dropTarget(zone);
    const step = n(stateRef.current.layout?.snap_mm, 5);
    const p = { x: snap(local.x, step), y: snap(local.y, step) };
    let item;
    if (type === 'rail') item = newRail(p.x - 150, p.y);
    else if (type === 'duct-h') item = newDuct(p.x - 150, p.y, false);
    else if (type === 'duct-v') item = newDuct(p.x, p.y - 150, true);
    else if (type === 'door-free') item = newDoorPiece(p.x, p.y);
    else item = newFreePiece(p.x, p.y);
    addItem(withBox(item, frame.box.id));
    setActiveBoxId(frame.box.id);
  }, [addItem]);

  const removeSelected = useCallback(() => {
    const ids = new Set(selectedIdsRef.current);
    if (ids.size === 0) return;
    if (ids.size > 1 && !window.confirm(`Supprimer les ${ids.size} éléments sélectionnés ?`)) return;
    change({ items: stateRef.current.items.filter((i) => !ids.has(i.id)) });
    setSelectedIds([]);
  }, [change]);

  const duplicateSelected = useCallback(() => {
    const ids = new Set(selectedIdsRef.current);
    const copies = stateRef.current.items.filter((i) => ids.has(i.id))
      .map((i) => ({ ...i, id: newId(i.kind[0]), x: i.x + 20, y: i.y + 20 }));
    if (copies.length === 0) return;
    change({ items: [...stateRef.current.items, ...copies] });
    setSelectedIds(copies.map((c) => c.id));
  }, [change]);

  const rotateSelected = useCallback(() => {
    updateItems(selectedIdsRef.current, (i) => ({ rot: i.rot === 90 ? 0 : 90 }));
  }, [updateItems]);

  const selectedIdsRef = useRef([]);
  selectedIdsRef.current = selectedIds;

  /** Aligner / répartir: boîtier par boîtier (les x / y sont dans le repère de chaque boîtier). */
  const perBoxEdit = (fn) => {
    const sel = new Set(selectedIds);
    let next = items;
    frames.forEach((f) => {
      const ids = new Set(items.filter((i) => sel.has(i.id) && boxIdOf(i) === f.box.id).map((i) => i.id));
      if (ids.size > 0) next = fn(next, ids);
    });
    change({ items: next });
  };
  const align = (mode) => perBoxEdit((list, ids) => alignItems(list, ids, mode));
  const distribute = (axis) => perBoxEdit((list, ids) => distributeItems(list, ids, axis));

  const fitPlateToItems = () => {
    const res = fitPlate(placed, n(layout.margin_mm, 15));
    if (!res) return;
    const byId = new Map(res.items.map((i) => [i.id, i]));
    setPlate(res.plate.w, res.plate.h, {}, items.map((i) => byId.get(i.id) || i), activeFrame.box.id);
    setTimeout(() => canvasRef.current?.fit(), 50);
  };

  const chooseEnclosure = (fit) => {
    // Boîtier couché: on garde le côté déjà choisi (gauche / droit), sinon côté gauche par défaut
    const orientation = fit.orientation === 'landscape'
      ? (activeFrame.box.orientation === 'side_right' ? 'side_right' : 'side_left') : 'portrait';
    setPlate(fit.plate.w, fit.plate.h, { enclosure_code: fit.enclosure.product_code, orientation }, null, activeFrame.box.id);
    setTimeout(() => canvasRef.current?.fit(), 50);
  };

  /** Debout ↔ couché: la largeur et la hauteur du fond permutent (les pièces restent droites). */
  const setOrientation = (orientation) => {
    const box = activeFrame.box;
    if (orientation === box.orientation) return;
    if (isLaidDown(orientation) !== isLaidDown(box.orientation)) {
      setPlate(plate.h, plate.w, { orientation }, null, box.id);
      setTimeout(() => canvasRef.current?.fit(), 50);
    } else {
      change({ layout: patchForBox(layout, box.id, { orientation }) });
    }
  };

  const clearEnclosure = () => change({ layout: patchForBox(layout, activeFrame.box.id, { enclosure_code: null }) });

  /** Le fond du boîtier actif reprend le fond de panneau de sa fiche (les pièces restent d'un bloc). */
  const reapplyEnclosurePlate = () => {
    if (!installed || !(installed.plate.w > 0 && installed.plate.h > 0)) return;
    setPlate(installed.plate.w, installed.plate.h, {}, null, activeFrame.box.id);
    setTimeout(() => canvasRef.current?.fit(), 50);
  };

  /** Réglage d'un boîtier (charnière, 2 portes, nom, écart, arrière de porte): sans étape d'annulation. */
  const setBoxSetting = (boxId, patch, tag) => {
    setLayout((l) => ({ ...l, ...patchForBox(l, boxId, patch) }));
    lastTag.current = { tag: tag || null, at: Date.now() };
    markDirty();
  };

  /**
   * Ajoute un boîtier à droite (vide de 600 × 600, ou le boîtier d'une fiche, retenu d'emblée).
   * Les pièces « à placer » suivent: elles passent à droite du nouveau dernier boîtier.
   */
  const addBox = (spec = null) => {
    const cur = stateRef.current;
    const extras = boxesOf(cur.layout).slice(1);
    if (extras.length + 1 >= MAX_BOXES) { setNotice(`Au plus ${MAX_BOXES} boîtiers par disposition.`); return; }
    const installedSpec = spec ? enclosureAsInstalled(spec, 'portrait') : null;
    const box = newBox({
      id: newBoxId(extras),
      enclosure_code: spec ? spec.product_code : null,
      plate_width_mm: installedSpec && installedSpec.plate.w > 0 ? installedSpec.plate.w : 600,
      plate_height_mm: installedSpec && installedSpec.plate.h > 0 ? installedSpec.plate.h : 600,
      gap_mm: 0,
    });
    const nextBoxes = [...extras, box];
    const nextFrames = boxFrames(boxesOf({ ...cur.layout, boxes: nextBoxes }), findEnclosureRef.current);
    const moved = movePendingToFrame(cur.items, pendingIdsRef.current, lastFrame(framesRef.current), lastFrame(nextFrames));
    change({ items: moved, layout: { boxes: nextBoxes } });
    setActiveBoxId(box.id);
    setSelectedIds([]);
    setTimeout(() => canvasRef.current?.fit(), 80);
  };

  /** Retire un boîtier supplémentaire: ses pièces vont dans la zone « à placer » (rien n'est supprimé). */
  const removeBox = (boxId) => {
    if (boxId === MAIN_BOX) return;
    const cur = stateRef.current;
    const frame = frameOf(framesRef.current, boxId);
    if (!frame) return;
    const mine = cur.items.filter((i) => boxIdOf(i) === boxId);
    const title = boxTitle(frame.box, frame.index);
    if (!window.confirm(mine.length > 0
      ? `Retirer ${title} ? Ses ${mine.length} pièce${mine.length > 1 ? 's' : ''} iront dans la zone « à placer » (rien n'est supprimé).`
      : `Retirer ${title} ?`)) return;
    const nextBoxes = boxesOf(cur.layout).slice(1).filter((b) => b.id !== boxId);
    const nextFrames = boxFrames(boxesOf({ ...cur.layout, boxes: nextBoxes }), findEnclosureRef.current);
    const oldLast = lastFrame(framesRef.current);
    const newLast = lastFrame(nextFrames);
    let rest = cur.items.filter((i) => boxIdOf(i) !== boxId);
    if (oldLast.box.id !== boxId) rest = movePendingToFrame(rest, pendingIdsRef.current, oldLast, newLast);
    const existing = rest.filter((i) => boxIdOf(i) === newLast.box.id && pendingIdsRef.current.has(i.id));
    const relocated = [
      ...pendingStrip(newLast, 'plate', existing, mine.filter((i) => i.zone !== 'door')),
      ...pendingStrip(newLast, 'door', existing, mine.filter((i) => i.zone === 'door')),
    ];
    change({ items: [...rest, ...relocated], layout: { boxes: nextBoxes } });
    setActiveBoxId(MAIN_BOX);
    setSelectedIds([]);
    setTimeout(() => canvasRef.current?.fit(), 80);
  };

  const toggleStatus = () => {
    const approved = layout.status === 'approved';
    if (!approved && (report.messages.length + doorReport.messages.length > 0)
      && !window.confirm(`Il reste ${report.messages.length + doorReport.messages.length} conflit(s). Approuver quand même ?`)) return;
    setNotice(approved ? '' : 'Disposition approuvée: une copie est gardée dans « Document → Versions ».');
    setSetting({ status: approved ? 'draft' : 'approved' }, 'status');
  };

  /** Restaure une version (historique). Reste annulable pour les fonds, les pièces, les boîtiers et l'orientation. */
  const restoreVersion = (snapshot) => {
    const keep = ['plate_width_mm', 'plate_height_mm', 'enclosure_code', 'orientation', 'hinge_side', 'door_count', 'boxes', 'margin_mm', 'spare_percent',
      'door_rear_depth_mm', 'avail_width_mm', 'avail_height_mm', 'avail_depth_mm', 'delta_t', 'snap_mm', 'notes'];
    const patch = { boxes: [] };
    keep.forEach((k) => { if (Object.prototype.hasOwnProperty.call(snapshot, k)) patch[k] = snapshot[k]; });
    setSelectedIds([]);
    setActiveBoxId(MAIN_BOX);
    change({ items: Array.isArray(snapshot.items) ? snapshot.items : [], layout: patch });
    setNotice('Version restaurée. Ctrl+Z pour revenir en arrière.');
    setTimeout(() => canvasRef.current?.fit(), 80);
  };

  const makePdf = async (planFormat) => {
    if (pdfBusy) return;
    setPdfBusy(true);
    try {
      const { generatePanelLayoutPDF } = await import('../PanelLayoutPDF');
      await generatePanelLayoutPDF({
        layout: { ...layout, version: versionRef.current },
        boxes: perBox,
        pendingCount: pendingIds.length,
        planFormat,
      });
    } catch (e) {
      console.error('PDF disposition:', e);
      window.alert(`Le PDF n'a pas pu être généré: ${e.message}`);
    } finally {
      setPdfBusy(false);
    }
  };

  const setSetting = (patch, tag) => {
    setLayout((l) => ({ ...l, ...patch }));
    lastTag.current = { tag: tag || null, at: Date.now() };
    markDirty();
  };

  // ----- Clavier -----
  useEffect(() => {
    const onKey = (e) => {
      if (isTyping(e.target)) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (ctrl && key === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return; }
      if (ctrl && (key === 'y' || (key === 'z' && e.shiftKey))) { e.preventDefault(); redo(); return; }
      if (ctrl && key === 'a') {
        e.preventDefault();
        setSelectedIds(stateRef.current.items.filter((i) => (i.zone === 'door') === (viewRef.current === 'door')).map((i) => i.id));
        return;
      }
      if (ctrl && key === 'd') { e.preventDefault(); duplicateSelected(); return; }
      if (e.key === 'Escape') { setSelectedIds([]); return; }
      const ids = selectedIdsRef.current;
      if (ids.length === 0) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSelected(); return; }
      if (key === 'r' && !ctrl) { e.preventDefault(); rotateSelected(); return; }
      const step = e.shiftKey ? 10 : 1;
      const arrows = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (arrows[e.key]) {
        e.preventDefault();
        moveItems(ids, arrows[e.key][0], arrows[e.key][1], { railSnap: false, tag: 'arrows' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moveItems, removeSelected, duplicateSelected, rotateSelected]);

  // ----- Rendu -----
  if (loadError) {
    return (
      <div className="fixed inset-0 z-50 bg-white dark:bg-gray-900 flex flex-col items-center justify-center gap-4 p-6 text-center">
        <AlertTriangle className="w-10 h-10 text-red-600" />
        <p className="text-gray-800 dark:text-gray-100">{loadError}</p>
        <Link href="/panneaux" className="min-h-[44px] px-4 inline-flex items-center rounded-lg bg-teal-600 text-white text-sm font-medium">Retour aux dispositions</Link>
      </div>
    );
  }
  if (!layout) {
    return (
      <div className="fixed inset-0 z-50 bg-white dark:bg-gray-900 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-teal-600" />
      </div>
    );
  }

  const inDoor = view === 'door';
  const zone = inDoor ? 'door' : 'plate';
  const activeReport = inDoor ? doorReport : report;
  const activePending = inDoor ? doorPendingIds : platePendingIds;
  const conflictCount = report.messages.length + doorReport.messages.length;
  const activeCount = activeReport.messages.length;
  const otherCount = conflictCount - activeCount;
  const switchView = (v) => { if (v !== view) { setSelectedIds([]); setView(v); } };
  const best = result?.suggestions.fits[0];
  const retainedCode = activeFrame.box.enclosure_code;
  const retainedFits = !result?.need || result.suggestions.fits.some((f) => f.enclosure.product_code === retainedCode);
  const several = frames.length > 1;
  const iconBtn = 'min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-40';

  // Cadres à dessiner (repère commun) pour la vue courante: fond ou porte de chaque boîtier
  const canvasFrames = frames.map((f) => {
    const o = originFor(f, zone);
    const box = f.box;
    const encLabel = box.enclosure_code ? `boîtier ${box.enclosure_code}${isLaidDown(box.orientation) ? ' (couché)' : ''}` : '';
    const title = several ? boxTitle(box, f.index) : (inDoor ? (f.door.estimated ? 'Porte estimée (aucun boîtier retenu)' : 'Porte') : 'Fond');
    const sub = inDoor
      ? `${several ? (f.door.estimated ? 'porte estimée' : 'porte') : ''} ${formatLength(f.door.w, unit)} × ${formatLength(f.door.h, unit)}${encLabel ? ` — ${encLabel}` : ''}`.trim()
      : `${several ? 'fond' : ''} ${formatLength(f.plate.w, unit)} × ${formatLength(f.plate.h, unit)}${encLabel ? ` — ${encLabel}` : ''}`.trim();
    const mine = perBox.find((b) => b.frame.box.id === box.id);
    return {
      id: box.id, x: o.x, y: o.y,
      w: inDoor ? f.door.w : f.plate.w, h: inDoor ? f.door.h : f.plate.h,
      title, sub, active: several && box.id === activeFrame.box.id,
      seam: inDoor ? f.seam : f.plateSeam,
      // Vue Porte: le fond et ses pièces en filigrane derrière la porte. Vue Fond: l'extérieur du boîtier autour du fond
      ghost: inDoor ? { items: mine ? mine.placed : [], x: o.x + f.door.plateX, y: o.y + f.door.plateY, w: f.plate.w, h: f.plate.h } : null,
      outline: !inDoor && several ? { x: o.x - f.door.plateX, y: o.y - f.door.plateY, w: f.door.w, h: f.door.h, estimated: f.door.estimated } : null,
      gap: f.index > 0 ? n(box.gap_mm) : null,
    };
  });
  const worldItems = (inDoor ? doorItemsAll : plateItemsAll).map((i) => toWorld(i, frames));

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100" style={{ height: '100dvh' }}>
      {/* Barre compacte */}
      <div className="flex items-center gap-2 px-2 py-1.5 border-b border-gray-200 dark:border-gray-700 flex-shrink-0">
        <Link
          href="/panneaux" className={iconBtn} title="Retour aux dispositions"
          onClick={(e) => { if (saveState !== 'saved' && !window.confirm('Des changements ne sont pas encore enregistrés. Quitter quand même ?')) e.preventDefault(); }}
        >
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <input
          type="text" value={layout.name || ''} onChange={(e) => setSetting({ name: e.target.value }, 'name')}
          aria-label="Nom de la disposition" autoCorrect="on" autoCapitalize="sentences" spellCheck
          className="flex-1 min-w-[7rem] max-w-md min-h-[44px] px-3 rounded-lg border border-transparent hover:border-gray-300 dark:hover:border-gray-600 focus:border-teal-500 bg-transparent font-semibold text-sm"
        />
        <div className="hidden xl:block text-xs text-gray-500 dark:text-gray-400 truncate">
          {[layout.project_code, layout.client_name, layout.submission_number && `Soum. ${layout.submission_number}`].filter(Boolean).join(' · ')}
        </div>
        <div className="flex-1" />
        <div className="inline-flex rounded-lg border border-gray-300 dark:border-gray-600 overflow-hidden" role="group" aria-label="Vue">
          {[['plate', 'Fond'], ['door', `Porte${doorItemsAll.length ? ` (${doorItemsAll.length})` : ''}`]].map(([v, l]) => (
            <button
              key={v} type="button" onClick={() => switchView(v)} aria-pressed={view === v}
              className={`px-3 min-h-[44px] text-sm font-medium ${view === v ? 'bg-teal-600 text-white' : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700'}`}
            >
              {l}
            </button>
          ))}
        </div>
        <button type="button" className={iconBtn} onClick={undo} disabled={undoStack.current.length === 0} title="Annuler (Ctrl+Z)"><Undo2 className="w-5 h-5" /></button>
        <button type="button" className={iconBtn} onClick={redo} disabled={redoStack.current.length === 0} title="Rétablir (Ctrl+Y)"><Redo2 className="w-5 h-5" /></button>
        <button type="button" className={iconBtn} onClick={() => canvasRef.current?.fit()} title="Ajuster la vue"><Maximize className="w-5 h-5" /></button>
        <button
          type="button" onClick={() => setMultiMode((m) => !m)} aria-pressed={multiMode}
          title="Sélection multiple au doigt: chaque tap ajoute ou retire une pièce (à la souris: Maj-clic ou rectangle)"
          className={`${iconBtn} ${multiMode ? 'bg-blue-600 border-blue-600 text-white hover:bg-blue-700 dark:hover:bg-blue-700' : ''}`}
        >
          <MousePointerClick className="w-5 h-5" />
        </button>
        <button
          type="button" onClick={togglePhotos} aria-pressed={showPhotos}
          title={hasPhotos
            ? (showPhotos ? 'Photos affichées sur le plan — cliquer pour revenir aux rectangles' : 'Afficher les photos de face sur le plan')
            : 'Aucune photo de face dans les fiches (Inventaire → fiche → onglet Panneau)'}
          className={`${iconBtn} ${showPhotos ? 'bg-teal-600 border-teal-600 text-white hover:bg-teal-700 dark:hover:bg-teal-700' : ''}`}
        >
          <ImageIcon className="w-5 h-5" />
        </button>
        {layout.submission_id && (
          <button
            type="button" onClick={() => setPrepOpen(true)}
            title="Matériel de la soumission: classer les lignes et saisir leurs dimensions"
            className="min-h-[44px] px-3 inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium"
          >
            <ClipboardList className="w-5 h-5" /><span className="hidden xl:inline">Matériel</span>
          </button>
        )}
        <UnitToggle unit={unit} onChange={setUnit} />
        <EditorDocumentMenu
          layout={layout} layoutId={layoutId} userId={userId} pdfBusy={pdfBusy}
          canSendEnclosure={!!layout.submission_id && boxes.some((b) => !!b.enclosure_code)}
          onPdf={makePdf} onToggleStatus={toggleStatus} onRestore={restoreVersion} ensureSaved={ensureSaved}
        />
        <div className="w-36 text-xs flex items-center gap-1.5" aria-live="polite">
          {saveState === 'saved' && <><Check className="w-4 h-4 text-green-600" /><span className="text-green-700 dark:text-green-400">Enregistré</span></>}
          {saveState === 'dirty' && <span className="text-gray-500 dark:text-gray-400">Modifié…</span>}
          {saveState === 'saving' && <><Loader2 className="w-4 h-4 animate-spin text-gray-500" /><span className="text-gray-500 dark:text-gray-400">Enregistrement…</span></>}
          {(saveState === 'error' || saveState === 'conflict') && (
            <button type="button" onClick={saveState === 'error' ? doSave : undefined} title={saveError} className="text-red-700 dark:text-red-400 inline-flex items-center gap-1 text-left">
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              {saveState === 'error' ? 'Non enregistré — réessayer' : 'Modifiée ailleurs'}
            </button>
          )}
        </div>
        <button type="button" className={iconBtn} onClick={() => setPanelOpen((o) => !o)} title={panelOpen ? 'Replier le panneau' : 'Ouvrir le panneau'}>
          {panelOpen ? <PanelRightClose className="w-5 h-5" /> : <PanelRightOpen className="w-5 h-5" />}
        </button>
      </div>

      {saveState === 'conflict' && (
        <div className="px-3 py-2 text-sm bg-red-50 dark:bg-red-900/30 text-red-800 dark:text-red-200 border-b border-red-200 dark:border-red-800 flex items-center gap-3 flex-shrink-0">
          <span className="flex-1">{saveError} Vos derniers changements ici ne sont pas enregistrés.</span>
          <button type="button" onClick={() => window.location.reload()} className="min-h-[44px] px-3 rounded-lg bg-red-700 text-white text-sm font-medium">Recharger</button>
        </div>
      )}

      {notice && (
        <div className="px-3 py-1.5 text-sm bg-teal-50 dark:bg-teal-950/40 text-teal-900 dark:text-teal-200 border-b border-teal-200 dark:border-teal-900 flex items-center gap-3 flex-shrink-0">
          <span className="flex-1">{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="min-h-[32px] px-2 underline text-sm">Fermer</button>
        </div>
      )}

      <div className="flex-1 min-h-0 flex flex-col md:flex-row">
        {/* Plan + ligne d'alertes */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0">
            <PanelCanvas
              key={view}
              ref={canvasRef}
              items={worldItems}
              frames={canvasFrames}
              report={activeReport}
              selectedIds={selectedIds} pendingIds={activePending}
              unit={unit} snapMm={n(layout.snap_mm, 5)} multiMode={multiMode}
              photos={showPhotos ? frontPhotos : null}
              onSelect={setSelectedIds}
              onMove={(ids, dx, dy) => moveItems(ids, dx, dy)}
              onDropSpec={(code, x, y) => { const spec = library.find((s) => s.product_code === code); if (spec) addFromSpec(spec, x, y); }}
              onTapFrame={(id) => { if (id) setActiveBoxId(id); }}
            />
          </div>
          <div
            className={`flex-shrink-0 px-3 py-1.5 text-xs border-t overflow-x-auto whitespace-nowrap flex items-center gap-3 ${
              activeCount ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900' : 'bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700'
            }`}
          >
            {several && (
              <span className="inline-flex items-center gap-1" role="group" aria-label="Boîtier actif">
                {frames.map((f) => (
                  <button
                    key={f.box.id} type="button" onClick={() => setActiveBoxId(f.box.id)} aria-pressed={f.box.id === activeFrame.box.id}
                    title={`${boxTitle(f.box, f.index)}: réglages dans le panneau de droite`}
                    className={`min-h-[32px] px-2 rounded-md border text-xs font-medium ${f.box.id === activeFrame.box.id
                      ? 'bg-teal-600 border-teal-600 text-white' : 'bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200'}`}
                  >
                    {f.index + 1}{f.box.label ? ` ${f.box.label}` : ''}
                  </button>
                ))}
              </span>
            )}
            {activeCount ? (
              <span style={{ color: '#c8371e' }} className="font-medium">
                {activeCount} conflit{activeCount > 1 ? 's' : ''}: {activeReport.messages.slice(0, 6).join(' · ')}{activeCount > 6 ? ' …' : ''}
              </span>
            ) : (
              <span className="text-green-700 dark:text-green-400">Aucun conflit {inDoor ? (several ? 'sur les portes' : 'sur la porte') : (several ? 'sur les fonds' : 'sur le fond')}.</span>
            )}
            {otherCount > 0 && (
              <button type="button" onClick={() => switchView(inDoor ? 'plate' : 'door')} className="underline font-medium" style={{ color: '#c8371e' }}>
                {otherCount} conflit{otherCount > 1 ? 's' : ''} {inDoor ? 'sur le fond' : 'sur la porte'}
              </button>
            )}
            {activePending.length > 0 && <span className="text-gray-600 dark:text-gray-300">{activePending.length} à placer</span>}
          </div>
        </div>

        {/* Panneau de droite */}
        {panelOpen && (
          <div className="flex-shrink-0 w-full md:w-[360px] xl:w-[400px] h-[45%] md:h-auto border-t md:border-t-0 md:border-l border-gray-200 dark:border-gray-700 flex flex-col min-h-0">
            {/* Résultat toujours visible (boîtier actif) */}
            <div className="flex-shrink-0 px-3 py-2 bg-teal-50 dark:bg-teal-950/40 border-b border-teal-200 dark:border-teal-900 text-xs grid grid-cols-3 gap-2">
              <div>
                <div className="text-teal-800 dark:text-teal-300 truncate" title={several ? boxTitle(activeFrame.box, activeFrame.index) : ''}>{several ? `Fond requis — ${activeFrame.index + 1}` : 'Fond requis'}</div>
                <div className="font-semibold text-sm">{result?.need ? `${formatLength(result.need.w, unit).replace(/ (mm|po)$/, '')} × ${formatLength(result.need.h, unit)}` : '—'}</div>
              </div>
              <div className="min-w-0">
                <div className="text-teal-800 dark:text-teal-300">{retainedCode ? 'Boîtier retenu' : 'Boîtier suggéré'}</div>
                {retainedCode ? (
                  <div className="font-semibold text-sm truncate" style={retainedFits ? undefined : { color: '#c8371e' }} title={retainedFits ? '' : 'Le boîtier retenu ne convient plus (voir l\'onglet Boîtier)'}>
                    {retainedCode}{retainedFits ? '' : ' — ne convient plus'}
                  </div>
                ) : (
                  <div className="font-semibold text-sm truncate" title={best?.enclosure.description || ''}>{best ? best.enclosure.product_code : (result?.need ? 'Aucun' : '—')}</div>
                )}
              </div>
              <div>
                <div className="text-teal-800 dark:text-teal-300">Conflits</div>
                <div className="font-semibold text-sm" style={conflictCount ? { color: '#c8371e' } : undefined}>{conflictCount}</div>
              </div>
            </div>
            <EditorSidePanel
              layout={layout} items={items} plate={plate} library={library} unit={unit} userId={userId}
              selectedIds={selectedIds} pendingIds={pendingIds} result={result} report={report}
              view={view} door={door} doorReport={doorReport} doorPendingIds={doorPendingIds}
              enclosure={enclosure} installed={installed} usableDepth={usableDepth}
              frames={frames} activeBox={activeFrame.box} activeIndex={activeFrame.index}
              onSetActiveBox={setActiveBoxId} onAddBox={addBox} onRemoveBox={removeBox} onBoxSetting={setBoxSetting} onMoveToBox={moveToBox}
              onSetView={switchView} onSetOrientation={setOrientation} onClearEnclosure={clearEnclosure}
              onReapplyEnclosurePlate={reapplyEnclosurePlate}
              onSelect={(ids) => { setSelectedIds(ids); }}
              onUpdateItems={updateItems}
              onAddFromSpec={addFromSpec}
              onAddManyFromSpec={addManyFromSpec}
              onAddBasic={addBasic}
              onRemove={removeSelected}
              onDuplicate={duplicateSelected}
              onRotate={rotateSelected}
              onAlign={align}
              onDistribute={distribute}
              onSetPlate={(w, h) => setPlate(w, h, {}, null, activeFrame.box.id)}
              onSetting={setSetting}
              onFitPlate={fitPlateToItems}
              onChooseEnclosure={chooseEnclosure}
              onLibraryChanged={loadLibrary}
              onOpenMaterials={layout.submission_id ? () => setPrepOpen(true) : null}
            />
          </div>
        )}
      </div>

      {prepOpen && (
        <MaterialPrepModal
          layoutId={layoutId} layout={layout} items={items} pendingIds={pendingIds}
          unit={unit} onUnitChange={setUnit} userId={userId}
          onClose={() => setPrepOpen(false)}
          onApplied={syncFromMaterials}
          onLibraryChanged={loadLibrary}
        />
      )}
    </div>
  );
}
