/**
 * @file app/api/delivery-notes/[id]/pdf/route.js
 * @description PDF d'un Bon de Livraison, à ouvrir dans le navigateur pour impression
 *              (bouton « Imprimer » de la liste BT/BL et du formulaire BL).
 *              - Même PDF que celui envoyé au client (version client; Prix Jobé → sans détails)
 *              - BL expédié sans signature → mise en page « bordereau pliable » (en-tête + adresse
 *                de livraison dans le quart supérieur gauche, pliage en 3 puis en 2 → pochette)
 *              - ?download=1 → téléchargement au lieu de l'affichage en ligne
 * @version 1.0.1
 * @date 2026-12-14
 * @changelog
 *   1.0.1 - `export const revalidate = 0` (avec force-dynamic): sans lui, Next.js 14 mettait en cache pour toujours les lectures Supabase d'une route GET seule
 *   1.0.0 - Version initiale
 */

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../../../lib/supabaseAdmin';
import { loadDeliveryNote } from '../../../../../lib/services/delivery-note-finalize.js';
import { DeliveryNotePDFService } from '../../../../../lib/services/email-service.js';

export const dynamic = 'force-dynamic';
// OBLIGATOIRE aussi: sans revalidate = 0, Next.js 14 met en cache (pour toujours) les lectures
// Supabase d'une route GET seule, même avec force-dynamic (voir lib/supabaseFetch.js).
export const revalidate = 0;

export async function GET(request, { params }) {
  const deliveryNoteId = parseInt(params?.id);
  if (isNaN(deliveryNoteId)) {
    return NextResponse.json({ success: false, error: 'ID invalide' }, { status: 400 });
  }

  try {
    const { deliveryNote, error } = await loadDeliveryNote(supabaseAdmin, deliveryNoteId);
    if (error || !deliveryNote) {
      return NextResponse.json({ success: false, error: 'Bon de livraison introuvable' }, { status: 404 });
    }

    const pdfService = new DeliveryNotePDFService();
    const pdfBuffer = pdfService.generatePDF(deliveryNote, {
      isClientVersion: true,
      hideDetailsForClient: deliveryNote.is_prix_jobe === true,
    });

    const { searchParams } = new URL(request.url);
    const download = searchParams.get('download') === '1';
    const fileName = `${deliveryNote.bl_number || 'BL'}.pdf`;

    return new NextResponse(pdfBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${fileName}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('Erreur PDF BL:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
