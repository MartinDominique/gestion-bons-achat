/**
 * @file app/bons-travail/bl/[id]/expedition/page.js
 * @description Page « Expédition sans signature » d'un BL: aperçu visuel du bordereau pliable
 *              tel qu'il sera imprimé, bouton « Accepter et expédier » (stock, BA, B/O, courriel),
 *              puis impression directe depuis cette page (window.print), sans onglet PDF.
 *              Sert aussi à réimprimer un BL déjà expédié sans signature (liste BT/BL → « Imprimer »).
 * @version 1.0.0
 * @date 2026-12-11
 * @changelog
 *   1.0.0 - Version initiale (Martin: voir le BL avant de l'accepter; l'onglet PDF automatique
 *           ne s'imprimait pas sur la tablette)
 */

'use client';

import { useParams } from 'next/navigation';
import DeliveryNoteShipPreview from '../../../../../components/delivery-notes/DeliveryNoteShipPreview';

export default function ExpeditionBLPage() {
  const params = useParams();
  return <DeliveryNoteShipPreview id={params.id} />;
}
