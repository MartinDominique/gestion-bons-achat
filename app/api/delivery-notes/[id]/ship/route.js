/**
 * @file app/api/delivery-notes/[id]/ship/route.js
 * @description Expédition d'un BL SANS signature du client (colis / pochette « bordereau d'expédition »).
 *              POST: le BL (draft / ready_for_signature) passe à `signed` avec `no_signature = true`
 *              (aucune signature), puis même finalisation que la signature: sortie de stock, suivi BA,
 *              BL de suivi backorder, courriel client + bureau (sent / pending_send), PDF joint au BA.
 *              Refus 409 si le BL est déjà signé / expédié.
 *              Réponse: { success, status, no_signature_saved, autoSendResult, backorder, pdf_url, warning? }
 * @version 1.0.0
 * @date 2026-12-11
 * @changelog
 *   1.0.0 - Version initiale
 */

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../../../lib/supabaseAdmin';
import { loadDeliveryNote, finalizeDeliveryNote } from '../../../../../lib/services/delivery-note-finalize.js';

export const dynamic = 'force-dynamic';

const SHIPPABLE = ['draft', 'ready_for_signature'];

export async function POST(request, { params }) {
  const deliveryNoteId = parseInt(params?.id);
  if (isNaN(deliveryNoteId)) {
    return NextResponse.json({ success: false, error: 'ID invalide' }, { status: 400 });
  }

  try {
    const { data: current, error: readError } = await supabaseAdmin
      .from('delivery_notes')
      .select('id, bl_number, status, client_id')
      .eq('id', deliveryNoteId)
      .maybeSingle();

    if (readError) {
      return NextResponse.json({ success: false, error: readError.message }, { status: 500 });
    }
    if (!current) {
      return NextResponse.json({ success: false, error: 'Bon de livraison introuvable' }, { status: 404 });
    }
    if (!SHIPPABLE.includes(current.status)) {
      return NextResponse.json(
        { success: false, error: `Ce BL est déjà ${current.status === 'sent' ? 'envoyé' : 'signé / finalisé'} (statut: ${current.status}).` },
        { status: 409 }
      );
    }
    if (!current.client_id) {
      return NextResponse.json({ success: false, error: 'Sélectionnez un client avant d\'expédier.' }, { status: 400 });
    }

    // 1. Passer le BL à `signed` sans signature. Si la colonne no_signature n'existe pas encore
    //    (migration non appliquée), on finalise quand même sans la marque (warning).
    const now = new Date().toISOString();
    let noSignatureSaved = true;
    let warning = null;

    let { error: markError } = await supabaseAdmin
      .from('delivery_notes')
      .update({ status: 'signed', no_signature: true, signature_timestamp: now, signature_data: null, client_signature_name: null })
      .eq('id', deliveryNoteId);

    if (markError) {
      console.error('Marquage no_signature refusé, repli sans la colonne:', markError.message);
      noSignatureSaved = false;
      warning = 'Colonne no_signature absente (migration 20261211 à appliquer): BL finalisé, mais la mention « sans signature » n\'est pas mémorisée.';
      const { error: fallbackError } = await supabaseAdmin
        .from('delivery_notes')
        .update({ status: 'signed', signature_timestamp: now })
        .eq('id', deliveryNoteId);
      if (fallbackError) {
        return NextResponse.json({ success: false, error: fallbackError.message }, { status: 500 });
      }
    }

    // 2. BL complet (après la mise à jour → le PDF du courriel prend la mise en page pliable)
    const { deliveryNote, error: fetchError } = await loadDeliveryNote(supabaseAdmin, deliveryNoteId);
    if (fetchError || !deliveryNote) {
      return NextResponse.json(
        { success: false, error: 'BL introuvable après la mise à jour', status: 'signed' },
        { status: 500 }
      );
    }
    if (!noSignatureSaved) deliveryNote.no_signature = true;

    // 3. Inventaire → BA lié → backorder → courriel → PDF joint au BA
    const result = await finalizeDeliveryNote(supabaseAdmin, deliveryNote, { requireSignature: false });

    return NextResponse.json({
      success: true,
      status: result.status,
      no_signature_saved: noSignatureSaved,
      autoSendResult: result.autoSendResult,
      backorder: result.backorder,
      pdf_url: `/api/delivery-notes/${deliveryNoteId}/pdf`,
      warning,
    });
  } catch (error) {
    console.error('Erreur expédition BL sans signature:', error);
    try {
      await supabaseAdmin.from('delivery_notes').update({ status: 'pending_send' }).eq('id', deliveryNoteId);
    } catch (e) {
      console.error('Erreur mise à jour statut:', e);
    }
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
