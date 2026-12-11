/**
 * @file components/delivery-notes/DeliveryNoteShipPreview.js
 * @description Écran « Expédition sans signature » d'un BL (page /bons-travail/bl/[id]/expedition):
 *              - Charge le BL (GET /api/delivery-notes/[id]) et affiche le bordereau pliable
 *                (`DeliveryNoteShipSheet`) À L'ÉCRAN, mis à l'échelle de la largeur disponible,
 *                avec le quart visible dans la pochette encadré en pointillé
 *              - BL brouillon / prêt: encadré des conséquences (stock, finalisation, courriels) +
 *                bouton « Accepter et expédier » (confirmation) → POST /api/delivery-notes/[id]/ship
 *                → impression directe (window.print) depuis cette page: aucun onglet PDF à ouvrir
 *              - BL déjà expédié sans signature: « Imprimer » (window.print) + lien PDF + retour liste
 *              - BL signé par le client: renvoi vers le PDF standard (ce bordereau ne s'applique pas)
 *              - Impression: seule la feuille (copie dans un portail au niveau de <body>) est imprimée,
 *                page lettre sans marge; tout le reste de l'app est masqué
 *              - Tablette d'abord: boutons 44 px, colonne sur petit écran
 * @version 1.0.0
 * @date 2026-12-11
 * @changelog
 *   1.0.0 - Version initiale
 */

'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import toast, { Toaster } from 'react-hot-toast';
import { ArrowLeft, Edit3, FileText, Loader2, Printer, Truck, AlertTriangle, CheckCircle2 } from 'lucide-react';
import DeliveryNoteShipSheet, { SHEET_WIDTH_PX, SHEET_HEIGHT_PX } from './DeliveryNoteShipSheet';

const SHIPPABLE = ['draft', 'ready_for_signature'];
const FINALIZED = ['signed', 'pending_send', 'sent'];

const PRINT_CSS = `
.bl-ship-print-root { display: none; }
@media print {
  @page { size: letter; margin: 0; }
  html, body { background: #fff !important; margin: 0 !important; padding: 0 !important; overflow: visible !important; height: auto !important; }
  body::before { display: none !important; }
  body > *:not(.bl-ship-print-root) { display: none !important; }
  .bl-ship-print-root { display: block !important; }
  .bl-ship-print-root .bl-ship-sheet { width: 8.5in !important; min-height: 11in !important; margin: 0 !important; }
}
`;

const btnBase = 'inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 font-medium text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed';

export default function DeliveryNoteShipPreview({ id }) {
  const router = useRouter();
  const [bl, setBl] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [shipping, setShipping] = useState(false);
  const [justShipped, setJustShipped] = useState(null); // résultat de /ship
  const [scale, setScale] = useState(1);
  const [sheetHeight, setSheetHeight] = useState(SHEET_HEIGHT_PX);
  const [mounted, setMounted] = useState(false);

  const frameRef = useRef(null);
  const sheetRef = useRef(null);

  useEffect(() => { setMounted(true); }, []);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch(`/api/delivery-notes/${id}?t=${Date.now()}`, { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Erreur serveur (${res.status})`);
      setBl(json.success ? json.data : json);
    } catch (err) {
      setError(err.message || 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { if (id) load(); }, [id, load]);

  // Mise à l'échelle de la feuille (816 px) selon la largeur disponible
  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const measure = () => {
      const w = frame.clientWidth || SHEET_WIDTH_PX;
      setScale(Math.min(1, w / SHEET_WIDTH_PX));
      if (sheetRef.current) setSheetHeight(Math.max(SHEET_HEIGHT_PX, sheetRef.current.offsetHeight));
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro) ro.observe(frame);
    window.addEventListener('resize', measure);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [bl, loading]);

  const status = justShipped?.status || bl?.status;
  const noSignature = justShipped ? true : bl?.no_signature === true;
  const canShip = !!bl && SHIPPABLE.includes(status);
  const isFinalized = !!bl && FINALIZED.includes(status);
  const signedByClient = isFinalized && !noSignature;
  const hideMaterials = bl?.is_prix_jobe === true;
  const recipients = Array.isArray(bl?.recipient_emails) ? bl.recipient_emails.filter(e => typeof e === 'string' && e && !e.startsWith('__fields:')) : [];
  const materialCount = Array.isArray(bl?.materials) ? bl.materials.length : 0;
  const missingClient = !!bl && !bl.client_id;

  const doPrint = () => {
    // Petit délai: laisse le navigateur peindre la copie d'impression
    setTimeout(() => window.print(), 150);
  };

  const handleShip = async () => {
    if (!bl || shipping) return;
    if (missingClient) { alert('Sélectionnez un client dans le BL avant d\'expédier.'); return; }
    if (materialCount === 0) { alert('Ajoutez au moins un matériau avant d\'expédier.'); return; }
    const msg = `Expédier ${bl.bl_number || 'ce BL'} SANS signature du client ?\n\n`
      + '• Le stock des matériaux sera sorti de l\'inventaire\n'
      + '• Le BL sera finalisé (plus modifiable)\n'
      + (recipients.length > 0 ? `• Courriel envoyé à: ${recipients.join(', ')} (+ bureau)` : '• Aucun courriel client (copie bureau seulement)');
    if (!window.confirm(msg)) return;

    setShipping(true);
    try {
      const res = await fetch(`/api/delivery-notes/${id}/ship`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        alert('Expédition impossible: ' + (data.error || `Erreur serveur (${res.status})`));
        return;
      }
      setJustShipped(data);
      if (data.warning) alert(data.warning);
      const sent = data.autoSendResult?.success;
      toast.success(
        sent
          ? 'BL expédié sans signature. Courriel envoyé.'
          : 'BL expédié sans signature (courriel non envoyé: ' + (data.autoSendResult?.reason || data.autoSendResult?.error || 'à envoyer manuellement') + ').',
        { duration: 5000 }
      );
      if (data.backorder?.followUpBlNumber) {
        toast(`BL de suivi créé: ${data.backorder.followUpBlNumber} (${data.backorder.boItemCount} item(s) en B/O)`, { duration: 7000 });
      }
      // Recharge en arrière-plan (statut, no_signature) puis impression
      load();
      doPrint();
    } catch (err) {
      alert('Erreur expédition: ' + (err.message || err));
    } finally {
      setShipping(false);
    }
  };

  const goList = () => router.push('/bons-travail');
  const goEdit = () => router.push(`/bons-travail/bl/${id}/modifier`);
  const pdfUrl = `/api/delivery-notes/${id}/pdf?t=${Date.now()}`;

  // ---------- Rendu ----------
  if (loading && !bl) {
    return (
      <div className="flex items-center justify-center py-24 text-gray-600 dark:text-gray-300">
        <Loader2 className="animate-spin mr-2" size={20} /> Chargement du bon de livraison...
      </div>
    );
  }
  if (error && !bl) {
    return (
      <div className="max-w-xl mx-auto p-6">
        <div className="bg-red-50 dark:bg-red-900/20 border border-red-300 dark:border-red-700 rounded-lg p-4 text-red-800 dark:text-red-200">
          <div className="flex items-center gap-2 font-semibold"><AlertTriangle size={18} /> Erreur</div>
          <p className="mt-1 text-sm">{error}</p>
        </div>
        <button type="button" onClick={goList} className={`${btnBase} mt-4 bg-gray-200 dark:bg-gray-700 text-gray-900 dark:text-gray-100`} style={{ minHeight: '44px' }}>
          <ArrowLeft size={16} /> Retour à la liste
        </button>
      </div>
    );
  }

  return (
    <div className="bl-ship-preview">
      <Toaster position="bottom-center" />
      <style>{PRINT_CSS}</style>

      {/* En-tête de la page */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
            <Truck className="text-teal-600 dark:text-teal-400" size={24} />
            Expédition sans signature
            <span className="text-teal-700 dark:text-teal-300">{bl?.bl_number}</span>
          </h1>
          <p className="text-sm text-gray-600 dark:text-gray-300">
            {canShip
              ? 'Vérifiez le bordereau ci-dessous, puis acceptez l\'expédition. Il s\'imprimera depuis cette page.'
              : signedByClient
                ? 'Ce BL a été signé par le client: le bordereau sans signature ne s\'applique pas.'
                : 'BL expédié sans signature. Vous pouvez le réimprimer ici.'}
          </p>
        </div>
      </div>

      {/* Bandeau de succès après expédition */}
      {justShipped && (
        <div className="mb-4 rounded-lg border border-green-300 dark:border-green-700 bg-green-50 dark:bg-green-900/20 p-3 text-green-900 dark:text-green-100 flex items-start gap-2">
          <CheckCircle2 size={20} className="shrink-0 mt-0.5" />
          <div className="text-sm">
            <div className="font-semibold">BL expédié. La fenêtre d&apos;impression s&apos;ouvre.</div>
            <div>Si elle ne s&apos;ouvre pas, appuyez sur « Imprimer » ci-dessous. Pliez la feuille en 3 puis en 2: la partie encadrée reste visible dans la pochette.</div>
          </div>
        </div>
      )}

      {/* Avertissements */}
      {canShip && missingClient && (
        <div className="mb-4 rounded-lg border border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-900/20 p-3 text-sm text-red-800 dark:text-red-200 flex items-center gap-2">
          <AlertTriangle size={18} /> Aucun client sur ce BL. Modifiez-le avant d&apos;expédier.
        </div>
      )}
      {canShip && !missingClient && materialCount === 0 && (
        <div className="mb-4 rounded-lg border border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-900/20 p-3 text-sm text-red-800 dark:text-red-200 flex items-center gap-2">
          <AlertTriangle size={18} /> Aucun matériau sur ce BL. Modifiez-le avant d&apos;expédier.
        </div>
      )}
      {hideMaterials && !signedByClient && (
        <div className="mb-4 rounded-lg border border-orange-300 dark:border-orange-700 bg-orange-50 dark:bg-orange-900/20 p-3 text-sm text-orange-900 dark:text-orange-100">
          Prix forfaitaire (Jobé): les matériaux ne figurent pas sur le bordereau client, comme sur le PDF.
        </div>
      )}

      {/* Conséquences + boutons (avant expédition) */}
      {canShip && (
        <div className="mb-4 rounded-lg border-2 border-teal-400 dark:border-teal-600 bg-teal-50 dark:bg-teal-900/20 p-4">
          <div className="font-semibold text-teal-900 dark:text-teal-100 mb-2">En acceptant:</div>
          <ul className="text-sm text-teal-900 dark:text-teal-100 list-disc pl-5 space-y-1">
            <li>Le stock des {materialCount} matériau{materialCount > 1 ? 'x' : ''} sort de l&apos;inventaire (suivi du BA et B/O comme à la signature)</li>
            <li>Le BL est finalisé: plus modifiable</li>
            <li>
              {recipients.length > 0
                ? <>Courriel envoyé à <span className="font-medium">{recipients.join(', ')}</span> (+ copie bureau)</>
                : <>Aucun courriel au client (copie bureau seulement)</>}
            </li>
            <li>Le bordereau s&apos;imprime ensuite depuis cette page</li>
          </ul>
          <div className="flex flex-col sm:flex-row gap-2 mt-4">
            <button
              type="button"
              onClick={handleShip}
              disabled={shipping || missingClient || materialCount === 0}
              className={`${btnBase} bg-teal-600 hover:bg-teal-700 text-white sm:flex-1`}
              style={{ minHeight: '48px' }}
            >
              {shipping ? <Loader2 className="animate-spin" size={18} /> : <Truck size={18} />}
              {shipping ? 'Expédition en cours...' : 'Accepter et expédier'}
            </button>
            <button type="button" onClick={goEdit} disabled={shipping} className={`${btnBase} bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700`} style={{ minHeight: '48px' }}>
              <Edit3 size={16} /> Modifier le BL
            </button>
            <button type="button" onClick={goList} disabled={shipping} className={`${btnBase} bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700`} style={{ minHeight: '48px' }}>
              <ArrowLeft size={16} /> Liste
            </button>
          </div>
        </div>
      )}

      {/* Boutons (BL finalisé) */}
      {isFinalized && (
        <div className="mb-4 flex flex-col sm:flex-row gap-2">
          {signedByClient ? (
            <a href={pdfUrl} target="_blank" rel="noreferrer" className={`${btnBase} bg-teal-600 hover:bg-teal-700 text-white`} style={{ minHeight: '48px' }}>
              <FileText size={18} /> Ouvrir le PDF du BL signé
            </a>
          ) : (
            <>
              <button type="button" onClick={doPrint} className={`${btnBase} bg-teal-600 hover:bg-teal-700 text-white sm:flex-1`} style={{ minHeight: '48px' }}>
                <Printer size={18} /> Imprimer le bordereau
              </button>
              <a href={pdfUrl} target="_blank" rel="noreferrer" className={`${btnBase} bg-white dark:bg-gray-800 border border-teal-500 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-900/20`} style={{ minHeight: '48px' }} title="Version PDF (si l'impression directe ne fonctionne pas)">
                <FileText size={16} /> PDF
              </a>
            </>
          )}
          <button type="button" onClick={goList} className={`${btnBase} bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700`} style={{ minHeight: '48px' }}>
            <ArrowLeft size={16} /> Retour à la liste
          </button>
        </div>
      )}

      {/* Aperçu de la feuille, mis à l'échelle */}
      {!signedByClient && bl && (
        <div ref={frameRef} className="w-full">
          <div className="text-xs text-gray-500 dark:text-gray-400 mb-1">
            Aperçu du bordereau (lettre 8½ × 11). Pointillé teal = partie visible dans la pochette après pliage.
          </div>
          <div className="relative mx-auto" style={{ width: `${SHEET_WIDTH_PX * scale}px`, height: `${sheetHeight * scale}px` }}>
            <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: `${SHEET_WIDTH_PX}px` }} className="shadow-xl ring-1 ring-gray-300 dark:ring-gray-600">
              <DeliveryNoteShipSheet ref={sheetRef} deliveryNote={bl} hideMaterials={hideMaterials} />
              {/* Repère écran: quart visible dans la pochette */}
              <div
                className="pointer-events-none absolute border-2 border-dashed border-teal-500"
                style={{ left: 0, top: 0, width: '4.25in', height: `${11 / 3}in` }}
              >
                <span className="absolute right-1 bottom-1 text-[10px] font-semibold text-teal-700 bg-white/80 px-1 rounded">visible dans la pochette</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Copie d'impression: seule cette feuille sort à l'imprimante */}
      {mounted && bl && !signedByClient && createPortal(
        <div className="bl-ship-print-root">
          <DeliveryNoteShipSheet deliveryNote={bl} hideMaterials={hideMaterials} />
        </div>,
        document.body
      )}
    </div>
  );
}
