/**
 * @file app/api/delivery-notes/[id]/send-email/route.js
 * @description API pour envoyer un BL par email (envoi manuel)
 *              Suivi de livraison: chaque courriel remis à Resend est journalisé dans `email_sends`
 *              (lib/services/email-log.js) avec son identifiant Resend; réponse `email_send`.
 * @version 1.6.1
 * @date 2026-12-26
 * @changelog
 *   1.6.1 - FIX « Sans description » sur le PDF: fiche produit relue par product_id OU product_code
 *   1.6.0 - FIX: la mise à jour « sent » écrivait des colonnes qui N'EXISTENT PAS dans delivery_notes en
 *           production (email_sent_at, email_sent_to, email_message_id, auto_send_success: déclarées dans
 *           la migration 20260212 mais absentes de la base) → UPDATE refusé en silence, BL resté « pending_send »
 *           après un envoi manuel, et GET en 404. Statut seul écrit et vérifié; identifiant Resend et
 *           destinataires dans le journal `email_sends` (erreur d'insert remontée dans `email_send.journal_warning`)
 *   1.5.0 - Sécurité: accès par jeton du lien de signature (?k=public_token), session ou secret cron; refus 401 sinon (audit 2026-12-18)
 *   1.4.0 - Produits assemblés (kits): la ligne d'un kit est remplacée par ses composantes à la sortie de stock (lib/services/product-kits.js)
 *   1.3.2 - Client Supabase créé avec `fetch` sans cache (lib/supabaseFetch.js): Next.js 14 pouvait servir ses lectures depuis le Data Cache figé
 *   1.3.1 - Fusion des items non-inventaire: sortie de stock toujours dans `products` (avant: la table dépendait de is_non_inventory)
 *   1.3.0 - Fix: fallback sur product_code si product_id est NULL (même pattern que BT).
 *           Sans ce fallback, les matériaux avec SKU texte non résolu étaient skippés
 *           → pas de décrément de stock, pas de mouvement d'inventaire.
 *   1.2.0 - Fix mouvement inventaire: colonne 'name' → 'reference_number' (BL number)
 *           + vérification erreur INSERT inventory_movements
 *   1.1.0 - Mise à jour delivered_quantity dans client_po_items quand BL lié à un BA
 *   1.0.0 - Version initiale
 */

import { NextResponse } from 'next/server';
import { authorizeDocumentAccess } from '../../../../../lib/auth/server';
import { createClient } from '@supabase/supabase-js';
import { noStoreFetch } from '../../../../../lib/supabaseFetch';
import { DeliveryNoteEmailService } from '../../../../../lib/services/email-service.js';
import { expandMaterialsWithKits } from '../../../../../lib/services/product-kits';
import { recordEmailSend, journalWarning, latestSendsByDocument } from '../../../../../lib/services/email-log';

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

    if (!id || isNaN(parseInt(id))) {
      return NextResponse.json({ error: 'ID du bon de livraison requis' }, { status: 400 });
    }

    const deliveryNoteId = parseInt(id);

    const {
      clientEmail,
      ccEmails = [],
      customMessage,
      sendToBureau = true
    } = body;

    // 1. Récupérer le BL complet
    const { data: deliveryNote, error: fetchError } = await supabaseAdmin
      .from('delivery_notes')
      .select(`
        *,
        client:clients(*),
        linked_po:purchase_orders(*),
        materials:delivery_note_materials(*)
      `)
      .eq('id', deliveryNoteId)
      .single();

    // Enrichir les matériaux
    if (!fetchError && deliveryNote && deliveryNote.materials) {
      for (let material of deliveryNote.materials) {
        const lookupCode = material.product_id || material.product_code;
        if (lookupCode) {
          const { data: product } = await supabaseAdmin
            .from('products')
            .select('*')
            .eq('product_id', lookupCode)
            .single();

          if (product) {
            material.product = product;
          }
        }

        if (!material.product && (material.product_code || material.description)) {
          material.product = {
            product_id: material.product_code || material.product_id,
            description: material.description,
            unit: material.unit,
            selling_price: material.unit_price
          };
        }
      }
    }

    if (fetchError || !deliveryNote) {
      return NextResponse.json({ error: 'Bon de livraison introuvable' }, { status: 404 });
    }

    // 2. Vérifications avant envoi
    if (deliveryNote.status !== 'signed' && deliveryNote.status !== 'pending_send') {
      return NextResponse.json(
        { error: 'Le bon de livraison doit être signé avant envoi' },
        { status: 400 }
      );
    }

    const emailToSend = clientEmail || deliveryNote.client?.email;
    if (!emailToSend) {
      return NextResponse.json(
        { error: 'Aucune adresse email disponible pour le client' },
        { status: 400 }
      );
    }

    // 3. Mettre le statut en "pending_send"
    if (deliveryNote.status !== 'pending_send') {
      await supabaseAdmin
        .from('delivery_notes')
        .update({ status: 'pending_send' })
        .eq('id', deliveryNoteId);
    }

    // 4. Préparer les CC
    const finalCcEmails = [...ccEmails];
    if (sendToBureau && process.env.COMPANY_EMAIL) {
      finalCcEmails.push(process.env.COMPANY_EMAIL);
    }

    // 5. Envoyer l'email
    const emailService = new DeliveryNoteEmailService();
    const result = await emailService.sendDeliveryNoteEmail(deliveryNote, {
      clientEmail: emailToSend,
      ccEmails: finalCcEmails,
      customMessage
    });

    if (!result.success) {
      return NextResponse.json({ error: result.error || 'Erreur lors de l\'envoi' }, { status: 500 });
    }

    // 6. Mettre à jour le statut (delivery_notes n'a PAS de colonnes email_*: voir 1.6.0)
    const { error: updateError } = await supabaseAdmin
      .from('delivery_notes')
      .update({ status: 'sent' })
      .eq('id', deliveryNoteId);
    if (updateError) {
      console.error('⚠️ Erreur mise à jour statut BL "sent":', updateError.message);
    }

    // 6a. Journal des envois (identifiant Resend, destinataires — suivi de livraison)
    const journal = await recordEmailSend(supabaseAdmin, {
      documentType: 'delivery_note',
      documentId: deliveryNoteId,
      documentNumber: deliveryNote.bl_number,
      clientId: deliveryNote.client_id,
      clientName: deliveryNote.client?.name || deliveryNote.client_name || null,
      recipients: emailToSend,
      cc: finalCcEmails,
      subject: `Bon de Livraison ${deliveryNote.bl_number}`,
      resendId: result.messageId || null,
    });

    // 7. Déduire l'inventaire
    // Vérifier si l'inventaire a déjà été déduit (via complete-signature)
    const { data: existingBLMovements } = await supabaseAdmin
      .from('inventory_movements')
      .select('id')
      .eq('reference_type', 'delivery_note')
      .eq('reference_number', deliveryNote.bl_number)
      .limit(1);

    if (existingBLMovements && existingBLMovements.length > 0) {
      console.log('📦 Inventaire déjà déduit pour BL', deliveryNote.bl_number, '(via signature) - skip');
    } else if (deliveryNote.materials && deliveryNote.materials.length > 0) {
      // Produits assemblés (kits): la ligne du kit est remplacée par ses composantes
      const { lines: stockMaterials } = await expandMaterialsWithKits(supabaseAdmin, deliveryNote.materials);

      for (const material of stockMaterials) {
        // Fallback product_code: voir WorkOrderForm.js:1135-1159 (même pattern côté BL)
        const pid = material.product_id || material.product_code;
        if (!pid || !material.quantity) continue;

        const qty = parseFloat(material.quantity) || 0;
        if (qty === 0) continue;

        const isCredit = qty < 0;
        const absQty = Math.abs(qty);
        const movementType = isCredit ? 'IN' : 'OUT';

        // Une seule table depuis la fusion des items non-inventaire (2026-11-28)
        const tableName = 'products';

        try {
          const { data: product } = await supabaseAdmin
            .from(tableName)
            .select('stock_qty')
            .eq('product_id', pid)
            .single();

          if (product) {
            const currentStock = parseFloat(product.stock_qty) || 0;
            const newStock = isCredit ? currentStock + absQty : currentStock - absQty;
            const roundedStock = Math.round(newStock * 10000) / 10000;

            await supabaseAdmin
              .from(tableName)
              .update({ stock_qty: roundedStock.toString() })
              .eq('product_id', pid);
          }

          const unitCost = Math.abs(parseFloat(material.unit_price) || 0);
          const totalCost = Math.round(absQty * unitCost * 100) / 100;

          const { error: mvtError } = await supabaseAdmin
            .from('inventory_movements')
            .insert({
              product_id: pid,
              product_description: material.description || material.product?.description || '',
              product_group: material.product?.product_group || '',
              unit: material.unit || 'UN',
              movement_type: movementType,
              quantity: absQty,
              unit_cost: unitCost,
              total_cost: totalCost,
              reference_type: 'delivery_note',
              reference_id: null,
              reference_number: deliveryNote.bl_number,
              notes: `BL ${deliveryNote.bl_number}${isCredit ? ' (CRÉDIT)' : ''} - ${deliveryNote.client?.name || deliveryNote.client_name || 'Client'}${material.kit_note || ''}`,
              created_at: new Date().toISOString()
            });

          if (mvtError) {
            console.error(`⚠️ Erreur mouvement inventaire pour ${pid}:`, mvtError);
          }
        } catch (invError) {
          console.error(`Erreur inventaire pour ${pid}:`, invError);
        }
      }
    }

    // 8. Mettre à jour delivered_quantity dans client_po_items si BL lié à un BA
    if (deliveryNote.linked_po_id && deliveryNote.materials && deliveryNote.materials.length > 0) {
      try {
        const { data: poItems } = await supabaseAdmin
          .from('client_po_items')
          .select('id, product_id, quantity, delivered_quantity')
          .eq('purchase_order_id', deliveryNote.linked_po_id);

        if (poItems && poItems.length > 0) {
          for (const material of deliveryNote.materials) {
            if (!material.product_id || !material.quantity) continue;

            const matchingPoItem = poItems.find(pi => pi.product_id === material.product_id);
            if (matchingPoItem) {
              const currentDelivered = parseFloat(matchingPoItem.delivered_quantity) || 0;
              const deliveredQty = parseFloat(material.quantity) || 0;
              const newDelivered = currentDelivered + deliveredQty;

              await supabaseAdmin
                .from('client_po_items')
                .update({
                  delivered_quantity: newDelivered,
                  updated_at: new Date().toISOString()
                })
                .eq('id', matchingPoItem.id);
            }
          }
        }
      } catch (err) {
        console.error('Erreur mise à jour delivered_quantity:', err);
      }
    }

    // 9. Ajouter PDF au BA si lié
    if (deliveryNote.linked_po_id && result.pdfBase64) {
      try {
        const { data: purchaseOrder } = await supabaseAdmin
          .from('purchase_orders')
          .select('files')
          .eq('id', deliveryNote.linked_po_id)
          .single();

        const newFile = {
          id: Date.now(),
          name: `BL-${deliveryNote.bl_number}.pdf`,
          data: result.pdfBase64,
          type: 'application/pdf',
          size: result.pdfBase64.length,
          uploadDate: new Date().toISOString()
        };

        const existingFiles = purchaseOrder?.files || [];
        await supabaseAdmin
          .from('purchase_orders')
          .update({ files: [...existingFiles, newFile] })
          .eq('id', deliveryNote.linked_po_id);
      } catch (err) {
        console.error('Erreur ajout PDF au BA:', err);
      }
    }

    const statusWarning = updateError
      ? `Courriel envoyé, mais le statut « envoyé » du BL n'a pas été enregistré (${updateError.message}). NE PAS renvoyer: actualiser la liste.`
      : null;
    return NextResponse.json({
      success: true,
      message: 'Email envoyé avec succès',
      messageId: result.messageId,
      sentTo: emailToSend,
      ccEmails: finalCcEmails,
      status_updated: !updateError,
      warning: statusWarning || journalWarning(journal, `le BL ${deliveryNote.bl_number}`),
      email_send: {
        resend_id: result.messageId || null,
        journal_saved: journal.ok,
        journal_warning: journalWarning(journal, `le BL ${deliveryNote.bl_number}`),
      },
    });

  } catch (error) {
    console.error('Erreur API envoi email BL:', error);
    return NextResponse.json(
      { error: 'Erreur interne du serveur', details: error.message },
      { status: 500 }
    );
  }
}

export async function GET(request, { params }) {
  try {
    // Sécurité: jeton du lien de signature (?k=) OU session OU secret cron (lib/auth/server.js)
    const access = await authorizeDocumentAccess(request, 'delivery_notes', params.id);
    if (!access.ok) return access.response;
    const { id } = params;

    if (!id || isNaN(parseInt(id))) {
      return NextResponse.json({ error: 'ID invalide' }, { status: 400 });
    }

    // delivery_notes n'a pas de colonnes email_*: le dernier envoi vient du journal `email_sends`
    const { data: deliveryNote, error } = await supabaseAdmin
      .from('delivery_notes')
      .select('id, bl_number, status')
      .eq('id', parseInt(id))
      .single();

    if (error) {
      return NextResponse.json({ error: 'Bon de livraison introuvable' }, { status: 404 });
    }

    const lastSend = (await latestSendsByDocument(supabaseAdmin, 'delivery_note', [deliveryNote.id])).byDocument?.[deliveryNote.id] || null;
    deliveryNote.email_sent_at = lastSend?.sent_at || null;
    deliveryNote.email_sent_to = Array.isArray(lastSend?.recipients) ? lastSend.recipients.join(', ') : null;
    deliveryNote.email_message_id = lastSend?.resend_id || null;
    deliveryNote.auto_send_success = deliveryNote.status === 'sent';
    deliveryNote.delivery_status = lastSend?.status || null;
    deliveryNote.delivery_status_detail = lastSend?.status_detail || null;

    return NextResponse.json({
      id: deliveryNote.id,
      bl_number: deliveryNote.bl_number,
      status: deliveryNote.status,
      emailSent: deliveryNote.status === 'sent',
      emailSentAt: deliveryNote.email_sent_at,
      emailSentTo: deliveryNote.email_sent_to,
      messageId: deliveryNote.email_message_id,
      autoSendSuccess: deliveryNote.auto_send_success
    });

  } catch (error) {
    return NextResponse.json({ error: 'Erreur interne du serveur' }, { status: 500 });
  }
}
