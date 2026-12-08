/**
 * @file components/panel/PhotoCropModal.js
 * @description Panneau virtuel — fenêtre de recadrage d'une photo de fiche, avant l'envoi.
 *              La photo de face est étirée aux dimensions réelles de la pièce sur le plan:
 *              elle doit donc être coupée au ras de la pièce (aucune marge autour).
 *              - Cadre déplaçable, 4 poignées de coin (44 px, souris et doigt)
 *              - « Pivoter » (quart de tour), « Toute la photo » (remet le cadre au complet)
 *              - Renvoie un JPEG recadré (1600 px max) via onConfirm(blob)
 *              Rendu dans un portail (au-dessus des autres fenêtres), Échap = annuler.
 * @version 1.0.0
 * @date 2026-12-07
 * @changelog
 *   1.0.0 - Version initiale
 */
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, RotateCw, Maximize2, X, Check } from 'lucide-react';

const MAX_SIDE = 1600;
const MIN_FRACTION = 0.05; // cadre minimal: 5 % de la photo
const FULL = { x0: 0, y0: 0, x1: 1, y1: 1 };
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Dessine la source (réduite à 1600 px max, pivotée de `quarter` quarts de tour) dans un canvas. */
function drawRotated(bitmap, quarter) {
  const ratio = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * ratio);
  const h = Math.round(bitmap.height * ratio);
  const swap = quarter % 2 === 1;
  const canvas = document.createElement('canvas');
  canvas.width = swap ? h : w;
  canvas.height = swap ? w : h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((quarter * Math.PI) / 2);
  ctx.drawImage(bitmap, -w / 2, -h / 2, w, h);
  return canvas;
}

export default function PhotoCropModal({ file, title = 'Recadrer la photo', hint = '', onCancel, onConfirm }) {
  const [bitmap, setBitmap] = useState(null);
  const [error, setError] = useState('');
  const [quarter, setQuarter] = useState(0);
  const [preview, setPreview] = useState(null); // { url, canvas }
  const [crop, setCrop] = useState(FULL);
  const [busy, setBusy] = useState(false);
  const imgRef = useRef(null);
  const gesture = useRef(null);

  // Décodage de la photo
  useEffect(() => {
    let cancelled = false;
    setBitmap(null);
    setError('');
    createImageBitmap(file)
      .then((b) => { if (!cancelled) setBitmap(b); })
      .catch(() => { if (!cancelled) setError('Cette photo ne peut pas être affichée ici. Elle sera envoyée telle quelle.'); });
    return () => { cancelled = true; };
  }, [file]);

  // Aperçu (refait à chaque quart de tour)
  useEffect(() => {
    if (!bitmap) return;
    const canvas = drawRotated(bitmap, quarter);
    setPreview({ url: canvas.toDataURL('image/jpeg', 0.9), canvas });
    setCrop(FULL);
  }, [bitmap, quarter]);

  useEffect(() => {
    // En capture: Échap ne ferme que cette fenêtre, pas celles du dessous
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      if (!busy) onCancel();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onCancel, busy]);

  const startGesture = (mode) => (e) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = imgRef.current.getBoundingClientRect();
    gesture.current = { mode, rect, startX: e.clientX, startY: e.clientY, start: crop };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const moveGesture = useCallback((e) => {
    const g = gesture.current;
    if (!g) return;
    const dx = (e.clientX - g.startX) / g.rect.width;
    const dy = (e.clientY - g.startY) / g.rect.height;
    const s = g.start;
    let next;
    if (g.mode === 'move') {
      const w = s.x1 - s.x0; const h = s.y1 - s.y0;
      const x0 = clamp(s.x0 + dx, 0, 1 - w); const y0 = clamp(s.y0 + dy, 0, 1 - h);
      next = { x0, y0, x1: x0 + w, y1: y0 + h };
    } else {
      next = { ...s };
      if (g.mode.includes('l')) next.x0 = clamp(s.x0 + dx, 0, s.x1 - MIN_FRACTION);
      if (g.mode.includes('r')) next.x1 = clamp(s.x1 + dx, s.x0 + MIN_FRACTION, 1);
      if (g.mode.includes('t')) next.y0 = clamp(s.y0 + dy, 0, s.y1 - MIN_FRACTION);
      if (g.mode.includes('b')) next.y1 = clamp(s.y1 + dy, s.y0 + MIN_FRACTION, 1);
    }
    setCrop(next);
  }, []);

  const endGesture = () => { gesture.current = null; };

  const confirm = async () => {
    if (busy) return;
    if (!preview) { onConfirm(file); return; } // photo non décodable: envoyée telle quelle
    setBusy(true);
    try {
      const src = preview.canvas;
      const sx = Math.round(crop.x0 * src.width); const sy = Math.round(crop.y0 * src.height);
      const sw = Math.max(1, Math.round((crop.x1 - crop.x0) * src.width));
      const sh = Math.max(1, Math.round((crop.y1 - crop.y0) * src.height));
      const out = document.createElement('canvas');
      out.width = sw; out.height = sh;
      out.getContext('2d').drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
      const blob = await new Promise((resolve) => out.toBlob(resolve, 'image/jpeg', 0.88));
      await onConfirm(blob || file);
    } finally {
      setBusy(false);
    }
  };

  if (typeof document === 'undefined') return null;
  const isFull = crop.x0 === 0 && crop.y0 === 0 && crop.x1 === 1 && crop.y1 === 1;
  const BTN = 'min-h-[44px] px-3 text-sm font-medium rounded-lg border border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50 inline-flex items-center justify-center gap-2';
  const handle = (mode, style) => (
    <div
      onPointerDown={startGesture(mode)} onPointerMove={moveGesture} onPointerUp={endGesture} onPointerCancel={endGesture}
      className="absolute w-11 h-11 flex items-center justify-center touch-none"
      style={{ ...style, cursor: mode === 'tl' || mode === 'br' ? 'nwse-resize' : 'nesw-resize' }}
    >
      <span className="w-4 h-4 rounded-sm bg-white border-2 border-teal-600 shadow" />
    </div>
  );

  return createPortal(
    <div className="fixed inset-0 z-[95] bg-black/70 flex items-center justify-center p-3" role="dialog" aria-modal="true" aria-label={title}>
      <div className="bg-white dark:bg-gray-900 rounded-xl shadow-2xl w-full max-w-2xl max-h-full flex flex-col overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-2 border-b border-gray-200 dark:border-gray-700">
          <div className="flex-1 min-w-0">
            <div className="font-semibold text-gray-900 dark:text-gray-100">{title}</div>
            {hint && <div className="text-xs text-gray-600 dark:text-gray-300">{hint}</div>}
          </div>
          <button type="button" onClick={onCancel} disabled={busy} title="Annuler" className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-auto bg-gray-100 dark:bg-gray-800 flex items-center justify-center p-3">
          {error ? (
            <p className="text-sm text-amber-700 dark:text-amber-400 p-6 text-center">{error}</p>
          ) : !preview ? (
            <Loader2 className="w-7 h-7 animate-spin text-gray-500 my-16" />
          ) : (
            <div className="relative inline-block select-none overflow-hidden leading-none">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img ref={imgRef} src={preview.url} alt="" draggable={false} className="block max-w-full" style={{ maxHeight: '60vh' }} />
              <div
                onPointerDown={startGesture('move')} onPointerMove={moveGesture} onPointerUp={endGesture} onPointerCancel={endGesture}
                className="absolute border-2 border-teal-500 touch-none"
                style={{
                  left: `${crop.x0 * 100}%`, top: `${crop.y0 * 100}%`,
                  width: `${(crop.x1 - crop.x0) * 100}%`, height: `${(crop.y1 - crop.y0) * 100}%`,
                  boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.55)', cursor: 'move',
                }}
              >
                {handle('tl', { left: -22, top: -22 })}
                {handle('tr', { right: -22, top: -22 })}
                {handle('bl', { left: -22, bottom: -22 })}
                {handle('br', { right: -22, bottom: -22 })}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-t border-gray-200 dark:border-gray-700">
          <button type="button" className={BTN} disabled={!preview || busy} onClick={() => setQuarter((q) => (q + 1) % 4)}>
            <RotateCw className="w-4 h-4" /> Pivoter
          </button>
          <button type="button" className={BTN} disabled={!preview || busy || isFull} onClick={() => setCrop(FULL)}>
            <Maximize2 className="w-4 h-4" /> Toute la photo
          </button>
          <span className="flex-1" />
          <button type="button" className={BTN} disabled={busy} onClick={onCancel}>Annuler</button>
          <button
            type="button" onClick={confirm} disabled={busy || (!preview && !error)}
            className="min-h-[44px] px-4 text-sm font-semibold rounded-lg bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-50 inline-flex items-center justify-center gap-2"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Utiliser cette photo
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
