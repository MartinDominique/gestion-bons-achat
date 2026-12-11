/**
 * @file components/delivery-notes/DeliveryNoteShipSheet.js
 * @description Bordereau pliable d'un BL expédié SANS signature, en HTML (feuille lettre 8½ × 11 po).
 *              - Même mise en page que le PDF (`DeliveryNotePDFService.addPackingHeader`):
 *                quart supérieur GAUCHE = en-tête + « LIVRER À » (face visible dans la pochette),
 *                quart supérieur DROIT = N°, date, BA, mention « EXPÉDIÉ SANS SIGNATURE — COLIS »,
 *                description; matériaux sous le premier pli; avis sans signature; pied de page
 *              - Repères de pliage gris en marge (plis à 1/3 et 2/3 de la hauteur, et au milieu)
 *              - Purement présentationnel: sert à l'APERÇU à l'écran (mis à l'échelle) ET à
 *                l'impression directe (`window.print()`) depuis la page /bons-travail/bl/[id]/expedition
 *              - Texte en noir pur; seuls le pied de page et les repères de pli sont gris
 *              - Prix Jobé: le tableau des matériaux est masqué comme sur le PDF client
 * @version 1.0.0
 * @date 2026-12-11
 * @changelog
 *   1.0.0 - Version initiale (aperçu visuel avant d'accepter l'expédition sans signature)
 */

'use client';

import { forwardRef } from 'react';

// Coordonnées de l'entreprise (identiques à lib/services/pdf-common.js)
const COMPANY = {
  name: 'Services TMT Inc.',
  address: '3195, 42e Rue Nord',
  city: 'Saint-Georges, QC G5Z 0V9',
  phone: '(418) 225-3875',
  email: 'info.servicestmt@gmail.com',
};

// Géométrie du pliage (lettre 8,5 × 11 po)
export const SHEET_WIDTH_PX = 816;   // 8,5 po × 96 px
export const SHEET_HEIGHT_PX = 1056; // 11 po × 96 px
const FOLD_Y = 11 / 3;               // 3,667 po: 1er pli horizontal
const FOLD_X = 8.5 / 2;              // 4,25 po: pli vertical
const MARGIN = 0.59;                 // 15 mm
const GAP = 0.236;                   // 6 mm de part et d'autre du pli vertical
const LEFT_W = FOLD_X - GAP - MARGIN;         // ≈ 3,42 po
const RIGHT_X = FOLD_X + GAP;                 // ≈ 4,49 po
const RIGHT_W = 8.5 - MARGIN - RIGHT_X;       // ≈ 3,42 po
const TOP_Y = 0.47;                           // 12 mm
const BAND_MAX_H = FOLD_Y - 0.24 - TOP_Y;     // dernier texte à ≥ 6 mm du pli

function formatDate(dateInput) {
  if (!dateInput) return 'N/A';
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput)) return dateInput;
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return String(dateInput);
  return d.toLocaleDateString('fr-CA', { timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit' });
}

function formatCurrency(amount) {
  return '$' + (parseFloat(amount) || 0).toFixed(2);
}

const cellBase = {
  border: '0.2mm solid #000',
  padding: '2mm 3mm',
  fontSize: '8pt',
  verticalAlign: 'middle',
  color: '#000',
};
// En-têtes: plus serrés pour que « COMMANDÉ » / « EXPÉDIÉ » tiennent dans leur colonne
const headBase = { ...cellBase, padding: '2mm 1mm', fontSize: '7pt', fontWeight: 700, textAlign: 'center' };

/**
 * @param {Object} props
 * @param {Object} props.deliveryNote - BL enrichi (client, linked_po, materials[].product) tel que GET /api/delivery-notes/[id]
 * @param {boolean} [props.hideMaterials] - Prix Jobé: masquer le tableau (comme la version client du PDF)
 * @param {string} [props.className]
 */
const DeliveryNoteShipSheet = forwardRef(function DeliveryNoteShipSheet({ deliveryNote, hideMaterials = false, className = '' }, ref) {
  const bl = deliveryNote || {};
  const client = bl.client || {};
  const clientName = client.name || bl.client_name || '';
  const addressLines = client.address
    ? String(client.address).split(/\r?\n/).map(l => l.trim()).filter(Boolean)
    : [];
  const baNumber = (bl.linked_po && bl.linked_po.po_number) ? bl.linked_po.po_number : (bl.linked_po_id || '');

  const materials = Array.isArray(bl.materials) ? bl.materials : [];
  const hasAnyPrices = materials.some(m => m.show_price === true);
  const hasAnyBO = materials.some(m => m.ordered_quantity != null && parseFloat(m.ordered_quantity) > 0);

  let grandTotal = 0;
  let hasBoItems = false;
  const rows = materials.map((m, idx) => {
    const qty = parseFloat(m.quantity) || 0;
    const unitPrice = m.product?.selling_price || m.unit_price || 0;
    const lineTotal = qty * unitPrice;
    if (m.show_price) grandTotal += lineTotal;
    const ordered = parseFloat(m.ordered_quantity) || 0;
    const prevDel = parseFloat(m.previously_delivered) || 0;
    const bo = ordered > 0 ? ordered - prevDel - qty : 0;
    if (bo > 0) hasBoItems = true;
    return {
      key: m.id || idx,
      code: m.code || m.product_code || m.product?.product_id || '',
      description: m.description || m.product?.description || 'Article',
      notes: (m.notes && String(m.notes).trim()) ? String(m.notes).trim() : '',
      quantity: String(qty),
      unit: m.unit || 'UN',
      ordered: ordered > 0 ? String(ordered) : '-',
      bo: ordered > 0 ? (bo > 0 ? String(bo) : '0') : '-',
      unitPrice: (hasAnyPrices && m.show_price) ? formatCurrency(unitPrice) : '',
      total: (hasAnyPrices && m.show_price) ? formatCurrency(lineTotal) : '',
    };
  });

  const foldMark = { position: 'absolute', background: '#9ca3af' };

  return (
    <div
      ref={ref}
      className={`bl-ship-sheet ${className}`}
      style={{
        position: 'relative',
        width: '8.5in',
        minHeight: '11in',
        boxSizing: 'border-box',
        background: '#fff',
        color: '#000',
        fontFamily: 'Helvetica, Arial, sans-serif',
        lineHeight: 1.25,
        paddingBottom: '0.7in',
        overflow: 'hidden',
      }}
    >
      {/* Repères de pliage (gris, en marge seulement) */}
      <div style={{ ...foldMark, left: 0, width: '7mm', height: '0.2mm', top: `${FOLD_Y}in` }} />
      <div style={{ ...foldMark, right: 0, width: '7mm', height: '0.2mm', top: `${FOLD_Y}in` }} />
      <div style={{ ...foldMark, left: 0, width: '7mm', height: '0.2mm', top: `${FOLD_Y * 2}in` }} />
      <div style={{ ...foldMark, right: 0, width: '7mm', height: '0.2mm', top: `${FOLD_Y * 2}in` }} />
      <div style={{ ...foldMark, top: 0, height: '6mm', width: '0.2mm', left: `${FOLD_X}in` }} />
      <div style={{ ...foldMark, bottom: 0, height: '6mm', width: '0.2mm', left: `${FOLD_X}in` }} />

      {/* Panneau GAUCHE: en-tête + LIVRER À (face visible dans la pochette) */}
      <div style={{ position: 'absolute', top: `${TOP_Y}in`, left: `${MARGIN}in`, width: `${LEFT_W}in`, maxHeight: `${BAND_MAX_H}in`, overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '4mm' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="Services TMT" style={{ width: '40mm', height: '18mm', objectFit: 'contain', flexShrink: 0 }} />
          <div style={{ paddingTop: '1.5mm' }}>
            <div style={{ fontWeight: 700, fontSize: '10pt' }}>{COMPANY.name}</div>
            <div style={{ fontSize: '7.5pt', lineHeight: 1.35 }}>
              <div>{COMPANY.address}</div>
              <div>{COMPANY.city}</div>
              <div>Tél: {COMPANY.phone}</div>
              <div>{COMPANY.email}</div>
            </div>
          </div>
        </div>
        <div style={{ borderTop: '0.5mm solid #000', marginTop: '3mm' }} />

        <div style={{ fontWeight: 700, fontSize: '9pt', marginTop: '4.5mm' }}>LIVRER À</div>
        <div style={{ fontWeight: 700, fontSize: '13pt', marginTop: '2mm', lineHeight: 1.2 }}>{clientName}</div>
        <div style={{ fontSize: '10.5pt', marginTop: '1.5mm', lineHeight: 1.35 }}>
          {addressLines.map((line, i) => <div key={i}>{line}</div>)}
        </div>
        <div style={{ fontSize: '9pt', marginTop: '1.5mm', lineHeight: 1.4 }}>
          {client.contact_name && <div>À l&apos;attention de: {client.contact_name}</div>}
          {client.phone && <div>Tél: {client.phone}</div>}
        </div>
      </div>

      {/* Panneau DROIT: titre, N°, date, BA, mention, description */}
      <div style={{ position: 'absolute', top: `${TOP_Y}in`, left: `${RIGHT_X}in`, width: `${RIGHT_W}in`, maxHeight: `${BAND_MAX_H}in`, overflow: 'hidden', textAlign: 'right' }}>
        <div style={{ fontWeight: 700, fontSize: '14pt', marginTop: '1.5mm' }}>BON DE LIVRAISON</div>
        <div style={{ fontWeight: 700, fontSize: '12pt', marginTop: '1mm' }}>{bl.bl_number || 'N/A'}</div>
        <div style={{ fontWeight: 700, fontSize: '9pt', marginTop: '2.5mm', lineHeight: 1.5 }}>
          <div>Date: {formatDate(bl.delivery_date)}</div>
          {baNumber ? <div>BA Client: {baNumber}</div> : null}
        </div>
        <div style={{ border: '0.4mm solid #000', marginTop: '3mm', padding: '1.6mm 2mm', textAlign: 'center', fontWeight: 700, fontSize: '8.5pt' }}>
          EXPÉDIÉ SANS SIGNATURE — COLIS
        </div>
        {bl.delivery_description ? (
          <div style={{ textAlign: 'left', marginTop: '4mm' }}>
            <div style={{ fontWeight: 700, fontSize: '9pt' }}>DESCRIPTION</div>
            <div style={{ fontSize: '9pt', marginTop: '1.5mm', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{bl.delivery_description}</div>
          </div>
        ) : null}
      </div>

      {/* Trait sous le premier pli */}
      <div style={{ position: 'absolute', top: `${FOLD_Y + 0.118}in`, left: `${MARGIN}in`, right: `${MARGIN}in`, borderTop: '0.5mm solid #000' }} />

      {/* Contenu sous le pli: matériaux + avis */}
      <div style={{ paddingTop: `${FOLD_Y + 0.4}in`, paddingLeft: `${MARGIN}in`, paddingRight: `${MARGIN}in` }}>
        {!hideMaterials && rows.length > 0 && (
          <>
            <div style={{ fontWeight: 700, fontSize: '10pt', marginBottom: '2mm' }}>MATÉRIAUX LIVRÉS</div>
            <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
              <colgroup>
                <col style={{ width: '28mm' }} />
                <col />
                {hasAnyBO ? (
                  <>
                    <col style={{ width: '13mm' }} />
                    <col style={{ width: '19mm' }} />
                    <col style={{ width: '19mm' }} />
                    <col style={{ width: '13mm' }} />
                  </>
                ) : (
                  <>
                    <col style={{ width: '15mm' }} />
                    <col style={{ width: '15mm' }} />
                  </>
                )}
                {hasAnyPrices && (
                  <>
                    <col style={{ width: '22mm' }} />
                    <col style={{ width: '25mm' }} />
                  </>
                )}
              </colgroup>
              <thead>
                <tr style={{ background: '#f0f0f0' }}>
                  <th style={headBase}>CODE</th>
                  <th style={headBase}>DESCRIPTION</th>
                  {hasAnyBO ? (
                    <>
                      <th style={headBase}>U/M</th>
                      <th style={headBase}>COMMANDÉ</th>
                      <th style={headBase}>EXPÉDIÉ</th>
                      <th style={headBase}>B/O</th>
                    </>
                  ) : (
                    <>
                      <th style={headBase}>QTÉ</th>
                      <th style={headBase}>UNITÉ</th>
                    </>
                  )}
                  {hasAnyPrices && (
                    <>
                      <th style={headBase}>PRIX</th>
                      <th style={headBase}>TOTAL</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.key} style={{ pageBreakInside: 'avoid', breakInside: 'avoid' }}>
                    <td style={{ ...cellBase, wordBreak: 'break-word' }}>{r.code}</td>
                    <td style={{ ...cellBase, wordBreak: 'break-word' }}>
                      {r.description}
                      {r.notes ? <div>Note: {r.notes}</div> : null}
                    </td>
                    {hasAnyBO ? (
                      <>
                        <td style={{ ...cellBase, textAlign: 'center' }}>{r.unit}</td>
                        <td style={{ ...cellBase, textAlign: 'center' }}>{r.ordered}</td>
                        <td style={{ ...cellBase, textAlign: 'center' }}>{r.quantity}</td>
                        <td style={{ ...cellBase, textAlign: 'center' }}>{r.bo}</td>
                      </>
                    ) : (
                      <>
                        <td style={{ ...cellBase, textAlign: 'center' }}>{r.quantity}</td>
                        <td style={{ ...cellBase, textAlign: 'center' }}>{r.unit}</td>
                      </>
                    )}
                    {hasAnyPrices && (
                      <>
                        <td style={{ ...cellBase, textAlign: 'right' }}>{r.unitPrice}</td>
                        <td style={{ ...cellBase, textAlign: 'right' }}>{r.total}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            {hasAnyBO && hasBoItems && (
              <div style={{ fontStyle: 'italic', fontSize: '8pt', color: '#b47800', marginTop: '2.5mm' }}>
                Certains items seront livrés ultérieurement.
              </div>
            )}
            {hasAnyPrices && grandTotal > 0 && (
              <div style={{ fontWeight: 700, fontSize: '9pt', textAlign: 'right', marginTop: '2.5mm' }}>
                Total matériaux: {formatCurrency(grandTotal)}
              </div>
            )}
          </>
        )}

        {/* Avis sans signature */}
        <div style={{ borderTop: '0.3mm solid #000', marginTop: '6mm', paddingTop: '4mm', fontSize: '9pt' }}>
          <div style={{ fontWeight: 700 }}>Livraison expédiée sans signature du client (colis).</div>
          <div style={{ fontStyle: 'italic', marginTop: '1.5mm' }}>
            Toute marchandise demeure la propriété de Services TMT Inc. jusqu&apos;au paiement complet.
          </div>
        </div>
      </div>

      {/* Pied de page discret (gris volontaire) */}
      <div style={{ position: 'absolute', bottom: '0.3in', left: `${MARGIN}in`, right: `${MARGIN}in`, fontSize: '8pt', color: '#646464', display: 'flex', justifyContent: 'space-between' }}>
        <span style={{ flex: 1, textAlign: 'center' }}>
          Pour toute question: {COMPANY.phone} • {COMPANY.name} • {COMPANY.email}
        </span>
      </div>
    </div>
  );
});

export default DeliveryNoteShipSheet;
