/**
 * @file app/api/delivery-notes/[id]/complete-signature/route.js
 * @description Signature complète + envoi automatique du BL + création BL suivi backorder
 * @version 1.8.0
 * @date 2026-12-18
 * @changelog
 *   1.8.0 - Sécurité: accès par jeton du lien de signature (?k=public_token), session ou secret cron; refus 401 sinon (audit 2026-12-18)
 *   1.7.1 - Client Supabase créé avec `fetch` sans cache (lib/supabaseFetch.js): Next.js 14 pouvait servir ses lectures depuis le Data Cache figé
 *   1.7.0 - Inventaire, suivi BA, backorder et courriel déplacés dans
 *           lib/services/delivery-note-finalize.js (partagé avec l'expédition SANS signature,
 *           route ship). Aucun changement de règle: même flux, mêmes réponses.
 *   1.6.1 - Fusion des items non-inventaire: sortie de stock toujours dans `products` (avant: la table dépendait de is_non_inventory)
 *   1.6.0 - Fix: fallback sur product_code si product_id est NULL (même pattern que BT).
 *           Sans ce fallback, les matériaux avec SKU texte non résolu étaient skippés
 *           → pas de décrément de stock, pas de mouvement d'inventaire.
 *   1.5.0 - Fix mouvement inventaire: colonne 'name' → 'reference_number' (BL number)
 *           + vérification erreur INSERT inventory_movements
 *   1.4.0 - Fix BO: inclure TOUS les items dans le BL de suivi (pas seulement les BO),
 *           items complétés avec quantity=0 pour vue complète commande côté client
 *   1.3.0 - Ajout gestion backorder (BO): après signature, si des items ont ordered_quantity
 *           et qu'il reste des quantités non livrées, crée automatiquement un BL de suivi
 *           en brouillon avec les quantités restantes et lie parent↔child
 *   1.2.0 - Inventaire déduit à la signature (avant envoi email), pas seulement si email réussit
 *           Protection anti-doublon via vérification inventory_movements existants
 *   1.1.0 - Ajout mise à jour delivered_quantity dans client_po_items (cohérence avec send-email)
 *   1.0.2 - Filtrer metadata __fields: dans recipient_emails (sélection checkboxes)
 *   1.0.1 - Fix: vérification erreur sur toutes les mises à jour DB,
 *           fallback sans colonnes optionnelles si update échoue
 *   1.0.0 - Version initiale
 */

import { NextResponse } from 'next/server';
import { authorizeDocumentAccess } from '../../../../../lib/auth/server';
import { createClient } from '@supabase/supabase-js';
import { noStoreFetch } from '../../../../../lib/supabaseFetch';
import { loadDeliveryNote, finalizeDeliveryNote } from '../../../../../lib/services/delivery-note-finalize.js';

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { global: { fetch: noStoreFetch } }
);

export async function POST(request, { params }) {
  try {
    // Sécurité: jeton du lien de signature (?k=) OU session OU secret cron (lib/auth/server.js)
    const access = await authorizeDocumentAccess(request, 'delivery_notes', params.id);
    if (!access.ok) return access.response;
    const { id } = params;
    const body = await request.json();

    console.log('Signature + envoi auto pour BL:', id);

    if (!id || isNaN(parseInt(id))) {
      return NextResponse.json({ error: 'ID invalide' }, { status: 400 });
    }

    const deliveryNoteId = parseInt(id);

    const {
      signature_data,
      client_signature_name,
      signature_timestamp
    } = body;

    if (!signature_data) {
      return NextResponse.json({ error: 'Données de signature requises' }, { status: 400 });
    }

    // 1. Sauvegarder la signature
    const { error: signatureError } = await supabaseAdmin
      .from('delivery_notes')
      .update({
        signature_data,
        signature_timestamp: signature_timestamp || new Date().toISOString(),
        client_signature_name,
        status: 'signed'
      })
      .eq('id', deliveryNoteId);

    if (signatureError) {
      console.error('Erreur sauvegarde signature BL:', signatureError);
      return NextResponse.json({ error: 'Erreur sauvegarde signature' }, { status: 500 });
    }

    // 2. Récupérer le BL complet (client, BA lié, matériaux enrichis)
    const { deliveryNote, error: fetchError } = await loadDeliveryNote(supabaseAdmin, deliveryNoteId);

    if (fetchError || !deliveryNote) {
      return NextResponse.json({
        signatureSaved: true,
        autoSendResult: { success: false, needsManualSend: true, reason: 'BL introuvable' },
        status: 'signed'
      });
    }

    // 3. Inventaire → BA lié → backorder → courriel (sent / pending_send) → PDF joint au BA
    const result = await finalizeDeliveryNote(supabaseAdmin, deliveryNote, { requireSignature: true });

    return NextResponse.json({
      signatureSaved: true,
      autoSendResult: result.autoSendResult,
      status: result.status,
      backorder: result.backorder
    });

  } catch (error) {
    console.error('Erreur API signature + envoi auto BL:', error);

    try {
      const { error: pendErrCatch } = await supabaseAdmin
        .from('delivery_notes')
        .update({ status: 'pending_send', auto_send_success: false })
        .eq('id', parseInt(params.id));
      if (pendErrCatch) {
        await supabaseAdmin.from('delivery_notes').update({ status: 'pending_send' }).eq('id', parseInt(params.id));
      }
    } catch (updateError) {
      console.error('Erreur mise à jour statut:', updateError);
    }

    return NextResponse.json(
      {
        signatureSaved: false,
        error: error.message,
        autoSendResult: { success: false, needsManualSend: true }
      },
      { status: 500 }
    );
  }
}
