/**
 * @file app/api/work-orders/[id]/send-email/route.js
 * @description Envoi du courriel BT (PDF) + sortie de stock.
 *              Suivi de livraison: chaque courriel remis à Resend est journalisé dans `email_sends`
 *              (lib/services/email-log.js) avec son identifiant Resend; la réponse porte
 *              `email_send` { resend_id, journal_warning } pour le suivi à l'écran.
 * @version 1.6.0
 * @date 2026-12-22
 * @changelog
 *   1.6.0 - Suivi de livraison: journal `email_sends` (identifiant Resend, erreur d'insert vérifiée et
 *           remontée dans `email_send.journal_warning`); erreur de mise à jour du statut remontée (`status_updated`)
 *   1.5.0 - Sécurité: accès par jeton du lien de signature (?k=public_token), session ou secret cron; refus 401 sinon (audit 2026-12-18)
 *   1.4.0 - Produits assemblés (kits): la ligne d'un kit est remplacée par ses composantes à la sortie de stock (lib/services/product-kits.js)
 *   1.3.0 - Fusion des items non-inventaire: produit et sortie de stock toujours dans `products`
 *   1.2.1 - Client Supabase créé avec `fetch` sans cache (lib/supabaseFetch.js): Next.js 14 pouvait servir ses lectures depuis le Data Cache figé
 *   1.0.0 - Version initiale (sans en-tête)
 */

// ============================================
// API ROUTE CORRIGÉE - ENVOI EMAIL BONS DE TRAVAIL
// Fichier: app/api/work-orders/[id]/send-email/route.js
// Structure: id=integer, client_id=integer, user_id=uuid
// v1.3.0 - 2026-11-28 - Fusion des items non-inventaire: produit et sortie de stock toujours dans `products`
// v1.2.0 - 2026-04-21 - Fix fallback product_code si product_id NULL (WorkOrderForm.js:1135-1159)
// v1.1.0 - 2026-04-13 - Fix mouvement inventaire: colonne 'name' → 'reference_number' (BT number)
//                        + vérification erreur INSERT inventory_movements
// ============================================

import { NextResponse } from 'next/server';
import { authorizeDocumentAccess } from '../../../../../lib/auth/server';
import { createClient } from '@supabase/supabase-js';
import { noStoreFetch } from '../../../../../lib/supabaseFetch';
import { WorkOrderEmailService } from '../../../../../lib/services/email-service.js';
import { expandMaterialsWithKits } from '../../../../../lib/services/product-kits';
import { recordEmailSend, journalWarning } from '../../../../../lib/services/email-log';

// Client Supabase avec clés service (pour contourner RLS)
const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { global: { fetch: noStoreFetch } }
);

// ============================================
// POST - ENVOYER EMAIL POUR UN BT SPÉCIFIQUE
// ============================================

export async function POST(request, { params }) {
  try {
    // Sécurité: jeton du lien de signature (?k=) OU session OU secret cron (lib/auth/server.js)
    const access = await authorizeDocumentAccess(request, 'work_orders', params.id);
    if (!access.ok) return access.response;
    const { id } = params;
    const body = await request.json();
    
    console.log('🚀 Envoi email BT:', id);

    // Validation des données
    if (!id || isNaN(parseInt(id))) {
      return NextResponse.json(
        { error: 'ID du bon de travail requis et doit être un nombre' },
        { status: 400 }
      );
    }

    const workOrderId = parseInt(id);

    // Options d'envoi depuis le body
    const {
      clientEmail,
      ccEmails = [],
      customMessage,
      sendToBureau = true
    } = body;

     // 1. Récupérer le bon de travail complet AVEC enrichissement manuel
    const { data: workOrder, error: fetchError } = await supabaseAdmin
      .from('work_orders')
      .select(`
        *,
        client:clients(*),
        linked_po:purchase_orders(*),
        materials:work_order_materials(*)
      `)
      .eq('id', workOrderId)
      .single();

    // Enrichir manuellement les matériaux
    if (!fetchError && workOrder && workOrder.materials) {
      for (let material of workOrder.materials) {
        if (material.product_id) {
          // Essayer products
          const { data: product } = await supabaseAdmin
            .from('products')
            .select('*')
            .eq('product_id', material.product_id)
            .single();
          
          if (product) {
            material.product = product;
          }
        }
        
        // Créer un objet virtuel si pas de product trouvé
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

    if (fetchError) {
      console.error('❌ Erreur récupération BT:', fetchError);
      return NextResponse.json(
        { error: 'Bon de travail introuvable' },
        { status: 404 }
      );
    }

    if (!workOrder) {
      return NextResponse.json(
        { error: 'Bon de travail introuvable' },
        { status: 404 }
      );
    }

    // 2. Vérifications avant envoi
    if (workOrder.status !== 'signed' && workOrder.status !== 'pending_send') {
      return NextResponse.json(
        { error: 'Le bon de travail doit être signé avant envoi' },
        { status: 400 }
      );
    }

    // Email du client
    const emailToSend = clientEmail || workOrder.client.email;
    if (!emailToSend) {
      return NextResponse.json(
        { error: 'Aucune adresse email disponible pour le client' },
        { status: 400 }
      );
    }

    console.log('📧 Email destinataire:', emailToSend);

    // 3. Mettre le statut en "pending_send" si pas déjà fait
    if (workOrder.status !== 'pending_send') {
      await supabaseAdmin
        .from('work_orders')
        .update({ status: 'pending_send' })
        .eq('id', workOrderId);
    }

    // 4. Préparer les emails CC
    const finalCcEmails = [...ccEmails];
    if (sendToBureau && process.env.COMPANY_EMAIL) {
      finalCcEmails.push(process.env.COMPANY_EMAIL);
    }

    // 5. Envoyer l'email
    const emailService = new WorkOrderEmailService();
    const result = await emailService.sendWorkOrderEmail(workOrder, {
      clientEmail: emailToSend,
      ccEmails: finalCcEmails,
      customMessage
    });

    if (!result.success) {
      console.error('❌ Erreur envoi email:', result.error);
      return NextResponse.json(
        { error: result.error || 'Erreur lors de l\'envoi' },
        { status: 500 }
      );
    }

    console.log('✅ Email envoyé avec succès:', result.messageId);

    // 6. Mettre à jour le statut en "sent"
    const { error: updateError } = await supabaseAdmin
      .from('work_orders')
      .update({ 
        status: 'sent',
        email_sent_at: new Date().toISOString(),
        email_sent_to: emailToSend,
        email_message_id: result.messageId,
        auto_send_success: true
      })
      .eq('id', workOrderId);

    // 6a. Journal des envois (suivi de livraison: webhook Resend / vérification par identifiant)
    const journal = await recordEmailSend(supabaseAdmin, {
      documentType: 'work_order',
      documentId: workOrderId,
      documentNumber: workOrder.bt_number,
      clientId: workOrder.client_id,
      clientName: workOrder.client?.name || null,
      recipients: emailToSend,
      cc: finalCcEmails,
      subject: `Bon de Travail ${workOrder.bt_number}`,
      resendId: result.messageId || null,
    });

      // 6b. Déduire/Ajouter les matériaux de l'inventaire
      // Vérifier si l'inventaire a déjà été déduit (via complete-signature)
      const { data: existingBTMovements } = await supabaseAdmin
        .from('inventory_movements')
        .select('id')
        .eq('reference_type', 'work_order')
        .eq('reference_number', workOrder.bt_number)
        .limit(1);

      if (existingBTMovements && existingBTMovements.length > 0) {
        console.log('📦 Inventaire déjà déduit pour BT', workOrder.bt_number, '(via signature) - skip');
      } else if (workOrder.materials && workOrder.materials.length > 0) {
        console.log('📦 Traitement inventaire pour', workOrder.materials.length, 'matériaux');

        // Produits assemblés (kits): la ligne du kit est remplacée par ses composantes
        const { lines: stockMaterials } = await expandMaterialsWithKits(supabaseAdmin, workOrder.materials);

        for (const material of stockMaterials) {
          // Fallback product_code: voir WorkOrderForm.js:1135-1159 (product_id parfois NULL)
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
            const { data: product, error: productError } = await supabaseAdmin
              .from(tableName)
              .select('stock_qty')
              .eq('product_id', pid)
              .single();

            if (!productError && product) {
              const currentStock = parseFloat(product.stock_qty) || 0;
              const newStock = isCredit ? currentStock + absQty : currentStock - absQty;
              const roundedStock = Math.round(newStock * 10000) / 10000;

              await supabaseAdmin
                .from(tableName)
                .update({ stock_qty: roundedStock.toString() })
                .eq('product_id', pid);

              console.log(`✅ Stock ${isCredit ? 'ajouté' : 'déduit'}: ${pid}: ${currentStock} → ${roundedStock}`);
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
                reference_type: 'work_order',
                reference_id: null,
                reference_number: workOrder.bt_number,
                notes: `BT ${workOrder.bt_number}${isCredit ? ' (CRÉDIT)' : ''} - ${workOrder.client?.company || workOrder.client?.name || 'Client'}${material.kit_note || ''}`,
                created_at: new Date().toISOString()
              });

            if (mvtError) {
              console.error(`⚠️ Erreur mouvement inventaire pour ${pid}:`, mvtError);
            }

          } catch (invError) {
            console.error(`⚠️ Erreur inventaire pour ${pid}:`, invError);
          }
        }
      }

      // 7. Ajouter le PDF au bon d'achat si lié
      console.log('🔍 DEBUG PDF:', {
        linked_po_id: workOrder.linked_po_id,
        hasPdfBase64: !!result.pdfBase64,
        pdfLength: result.pdfBase64?.length
      });
      
      if (workOrder.linked_po_id && result.pdfBase64) {
          try {
            // Récupérer les fichiers existants du BA
            const { data: purchaseOrder } = await supabaseAdmin
              .from('purchase_orders')
              .select('files')
              .eq('id', workOrder.linked_po_id)
              .single();
        
            // Préparer le nouveau fichier
            const newFile = {
              id: Date.now(),
              name: `BT-${workOrder.bt_number}.pdf`,
              data: result.pdfBase64
            };
        
            // Combiner avec fichiers existants
            const existingFiles = purchaseOrder?.files || [];
            const updatedFiles = [...existingFiles, newFile];
        
            // Mettre à jour le BA
            await supabaseAdmin
              .from('purchase_orders')
              .update({ files: updatedFiles })
              .eq('id', workOrder.linked_po_id);
        
            console.log('✅ PDF ajouté au BA:', workOrder.linked_po_id);
          } catch (error) {
            console.error('⚠️ Erreur ajout PDF au BA:', error);
            // Non bloquant - l'email est déjà envoyé
          }
        }

    if (updateError) {
      console.error('⚠️ Erreur mise à jour statut:', updateError);
      // L'email est envoyé mais le statut pas mis à jour - pas critique
    }
    
    // 8. Réponse de succès
    const statusWarning = updateError
      ? `Courriel envoyé, mais le statut « envoyé » du BT n'a pas été enregistré (${updateError.message}). NE PAS renvoyer: actualiser la liste.`
      : null;
    return NextResponse.json({
      success: true,
      message: 'Email envoyé avec succès',
      messageId: result.messageId,
      sentTo: emailToSend,
      ccEmails: finalCcEmails,
      status_updated: !updateError,
      warning: statusWarning || journalWarning(journal, `le BT ${workOrder.bt_number}`),
      email_send: {
        resend_id: result.messageId || null,
        journal_saved: journal.ok,
        journal_warning: journalWarning(journal, `le BT ${workOrder.bt_number}`),
      },
    });

  } catch (error) {
    console.error('💥 Erreur API envoi email:', error);
    return NextResponse.json(
      { 
        error: 'Erreur interne du serveur',
        details: error.message || 'Erreur inconnue'
      },
      { status: 500 }
    );
  }
}

// ============================================
// GET - STATUT D'ENVOI D'UN BT
// ============================================

export async function GET(request, { params }) {
  try {
    // Sécurité: jeton du lien de signature (?k=) OU session OU secret cron (lib/auth/server.js)
    const access = await authorizeDocumentAccess(request, 'work_orders', params.id);
    if (!access.ok) return access.response;
    const { id } = params;

    if (!id || isNaN(parseInt(id))) {
      return NextResponse.json(
        { error: 'ID invalide' },
        { status: 400 }
      );
    }

    const workOrderId = parseInt(id);

    const { data: workOrder, error } = await supabaseAdmin
      .from('work_orders')
      .select('id, bt_number, status, email_sent_at, email_sent_to, email_message_id, auto_send_success')
      .eq('id', workOrderId)
      .single();

    if (error) {
      return NextResponse.json(
        { error: 'Bon de travail introuvable' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      id: workOrder.id,
      bt_number: workOrder.bt_number,
      status: workOrder.status,
      emailSent: workOrder.status === 'sent',
      emailSentAt: workOrder.email_sent_at,
      emailSentTo: workOrder.email_sent_to,
      messageId: workOrder.email_message_id,
      autoSendSuccess: workOrder.auto_send_success
    });

  } catch (error) {
    console.error('💥 Erreur API statut email:', error);
    return NextResponse.json(
      { error: 'Erreur interne du serveur' },
      { status: 500 }
    );
  }
}
