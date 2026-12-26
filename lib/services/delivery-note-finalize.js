/**
 * @file lib/services/delivery-note-finalize.js
 * @description Finalisation d'un Bon de Livraison (BL) une fois la livraison confirmée,
 *              partagée par la signature du client (complete-signature) et par
 *              l'expédition SANS signature (route ship: colis / pochette).
 *              - loadDeliveryNote(): BL complet + client + BA lié + matériaux enrichis (fiche produit)
 *              - finalizeDeliveryNote(): sortie de stock (anti-doublon), delivered_quantity du BA,
 *                BL de suivi backorder, courriel client + bureau (statut sent / pending_send),
 *                PDF joint au BA lié
 *              Logique reprise telle quelle de complete-signature v1.6.1 (aucun changement de règle).
 * @version 1.2.1
 * @date 2026-12-26
 * @changelog
 *   1.2.1 - FIX « Sans description » sur le PDF envoyé: fiche produit relue par product_id OU product_code
 *   1.2.0 - FIX + suivi de livraison: la 1re mise à jour « sent » écrivait email_sent_at / email_sent_to /
 *           email_message_id / auto_send_success, colonnes ABSENTES de delivery_notes en production
 *           (échouait toujours, repli silencieux sur le statut seul). Statut seul écrit; identifiant Resend
 *           et destinataires journalisés dans `email_sends` (lib/services/email-log.js); `autoSendResult.resendId`
 *   1.1.0 - Produits assemblés (kits): la ligne d'un kit est remplacée par ses composantes à la sortie de stock (lib/services/product-kits.js); delivered_quantity du BA reste sur la ligne du kit
 *   1.0.0 - Version initiale: extraction de complete-signature pour réutilisation par « ship »
 */

import { DeliveryNoteEmailService } from './email-service.js';
import { expandMaterialsWithKits } from './product-kits';
import { recordEmailSend, journalWarning } from './email-log';

/**
 * Charge un BL complet (client, BA lié, matériaux enrichis de leur fiche produit).
 * @returns {Promise<{deliveryNote: object|null, error: object|null}>}
 */
export async function loadDeliveryNote(supabaseAdmin, deliveryNoteId) {
  const { data: deliveryNote, error } = await supabaseAdmin
    .from('delivery_notes')
    .select(`
      *,
      client:clients(*),
      linked_po:purchase_orders(*),
      materials:delivery_note_materials(*)
    `)
    .eq('id', deliveryNoteId)
    .single();

  if (error || !deliveryNote) {
    return { deliveryNote: null, error: error || new Error('BL introuvable') };
  }

  if (deliveryNote.materials) {
    for (const material of deliveryNote.materials) {
      const lookupCode = material.product_id || material.product_code;
      if (lookupCode) {
        const { data: product } = await supabaseAdmin
          .from('products')
          .select('*')
          .eq('product_id', lookupCode)
          .single();
        if (product) material.product = product;
      }
      if (!material.product && (material.product_code || material.description)) {
        material.product = {
          product_id: material.product_code || material.product_id,
          description: material.description,
          unit: material.unit,
          selling_price: material.unit_price,
        };
      }
    }
  }

  return { deliveryNote, error: null };
}

async function setPendingSend(supabaseAdmin, deliveryNoteId) {
  const { error } = await supabaseAdmin
    .from('delivery_notes')
    .update({ status: 'pending_send', auto_send_success: false })
    .eq('id', deliveryNoteId);
  if (error) {
    await supabaseAdmin.from('delivery_notes').update({ status: 'pending_send' }).eq('id', deliveryNoteId);
  }
}

function checkCanAutoSend(deliveryNote, { requireSignature }) {
  const cleanEmails = (deliveryNote.recipient_emails || []).filter(e => !String(e).startsWith('__fields:'));
  const hasClientEmails = cleanEmails.length > 0;
  const hasBureauEmail = !!process.env.COMPANY_EMAIL;

  if (!hasClientEmails && !hasBureauEmail) {
    return { canSend: false, reason: 'Aucune adresse email configurée' };
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  let emailsToValidate = [];
  if (hasClientEmails) emailsToValidate = [...cleanEmails];
  if (hasBureauEmail) emailsToValidate.push(process.env.COMPANY_EMAIL);

  if (!emailsToValidate.some(email => email && emailRegex.test(email))) {
    return { canSend: false, reason: 'Aucun email valide trouvé' };
  }

  if (requireSignature && !deliveryNote.signature_data) {
    return { canSend: false, reason: 'Aucune signature trouvée' };
  }

  if (!deliveryNote.delivery_date || !deliveryNote.client_id) {
    return { canSend: false, reason: 'Données BL incomplètes' };
  }

  if (!process.env.RESEND_API_KEY) {
    return { canSend: false, reason: 'Service email non configuré' };
  }

  return { canSend: true, reason: 'Prêt pour envoi automatique' };
}

/**
 * Sortie de stock + mouvements d'inventaire (anti-doublon par N° de BL),
 * puis delivered_quantity des lignes du BA lié.
 */
async function applyInventory(supabaseAdmin, deliveryNote) {
  if (!deliveryNote.materials || deliveryNote.materials.length === 0) return;

  const { data: existingMovements } = await supabaseAdmin
    .from('inventory_movements')
    .select('id')
    .eq('reference_type', 'delivery_note')
    .eq('reference_number', deliveryNote.bl_number)
    .limit(1);

  if (existingMovements && existingMovements.length > 0) {
    console.log('📦 Inventaire déjà déduit pour BL', deliveryNote.bl_number, '- skip');
  } else {
    console.log('📦 Traitement inventaire pour', deliveryNote.materials.length, 'matériaux');

    // Produits assemblés (kits): la ligne du kit est remplacée par ses composantes
    // (qté kit × qté par kit); le kit lui-même n'a pas de stock.
    const { lines: stockMaterials } = await expandMaterialsWithKits(supabaseAdmin, deliveryNote.materials);

    for (const material of stockMaterials) {
      // Fallback product_code: voir WorkOrderForm.js (même pattern côté BL)
      const pid = material.product_id || material.product_code;
      if (!pid || !material.quantity) continue;

      const qty = parseFloat(material.quantity) || 0;
      if (qty === 0) continue;

      const isCredit = qty < 0;
      const absQty = Math.abs(qty);
      const movementType = isCredit ? 'IN' : 'OUT';

      try {
        const { data: product } = await supabaseAdmin
          .from('products')
          .select('stock_qty')
          .eq('product_id', pid)
          .single();

        if (product) {
          const currentStock = parseFloat(product.stock_qty) || 0;
          const newStock = isCredit ? currentStock + absQty : currentStock - absQty;
          const roundedStock = Math.round(newStock * 10000) / 10000;

          await supabaseAdmin
            .from('products')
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
            reference_type: 'delivery_note',
            reference_id: null,
            reference_number: deliveryNote.bl_number,
            notes: `BL ${deliveryNote.bl_number}${isCredit ? ' (CRÉDIT)' : ''} - ${deliveryNote.client?.name || deliveryNote.client_name || 'Client'}${material.kit_note || ''}`,
            created_at: new Date().toISOString(),
          });

        if (mvtError) {
          console.error(`⚠️ Erreur mouvement inventaire pour ${pid}:`, mvtError);
        }
      } catch (invError) {
        console.error(`⚠️ Erreur inventaire pour ${pid}:`, invError);
      }
    }
  }

  // delivered_quantity dans client_po_items si BL lié à un BA
  if (deliveryNote.linked_po_id) {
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

            await supabaseAdmin
              .from('client_po_items')
              .update({
                delivered_quantity: currentDelivered + deliveredQty,
                updated_at: new Date().toISOString(),
              })
              .eq('id', matchingPoItem.id);
          }
        }
      }
    } catch (err) {
      console.error('Erreur mise à jour delivered_quantity:', err);
    }
  }
}

/**
 * Crée le BL de suivi (brouillon) si des quantités commandées restent à livrer.
 * @returns {Promise<object|null>} { followUpBlId, followUpBlNumber, boItemCount } ou null
 */
async function createBackorderFollowUp(supabaseAdmin, deliveryNote) {
  if (!deliveryNote.materials || deliveryNote.materials.length === 0) return null;

  const trackedItems = deliveryNote.materials.filter(m => m.ordered_quantity);
  const boItems = trackedItems.filter(m => {
    const totalDelivered = (parseFloat(m.previously_delivered) || 0) + (parseFloat(m.quantity) || 0);
    return totalDelivered < parseFloat(m.ordered_quantity);
  });

  if (boItems.length === 0) return null;

  try {
    console.log(`📦 BO détecté: ${boItems.length} item(s) en backorder pour BL ${deliveryNote.bl_number}`);

    const followUpData = {
      client_id: deliveryNote.client_id,
      client_name: deliveryNote.client_name,
      linked_po_id: deliveryNote.linked_po_id || null,
      delivery_date: new Date().toISOString().split('T')[0],
      delivery_description: `SUITE ${deliveryNote.bl_number} — BACKORDER`,
      status: 'draft',
      is_prix_jobe: deliveryNote.is_prix_jobe || false,
      recipient_emails: deliveryNote.recipient_emails || [],
      parent_bl_id: deliveryNote.id,
    };

    const { data: followUpBL, error: followUpError } = await supabaseAdmin
      .from('delivery_notes')
      .insert([followUpData])
      .select()
      .single();

    if (followUpError) {
      console.error('Erreur création BL suivi BO:', followUpError);
      return null;
    }

    console.log(`✅ BL suivi créé: ${followUpBL.bl_number} (id: ${followUpBL.id})`);

    // Tous les items suivis (les complétés à 0) pour voir la commande complète
    const followUpMaterials = trackedItems.map(m => {
      const prevDelivered = parseFloat(m.previously_delivered) || 0;
      const currentDelivered = parseFloat(m.quantity) || 0;
      const orderedQty = parseFloat(m.ordered_quantity);
      const remainingQty = Math.max(0, orderedQty - prevDelivered - currentDelivered);

      return {
        delivery_note_id: followUpBL.id,
        product_id: m.product_id || null,
        product_code: m.product_code || null,
        description: m.description || null,
        quantity: remainingQty,
        unit: m.unit || 'UN',
        unit_price: parseFloat(m.unit_price) || 0,
        show_price: m.show_price || false,
        notes: m.notes || null,
        ordered_quantity: orderedQty,
        previously_delivered: prevDelivered + currentDelivered,
      };
    });

    const { error: matError } = await supabaseAdmin
      .from('delivery_note_materials')
      .insert(followUpMaterials);
    if (matError) {
      console.error('Erreur création matériaux BL suivi:', matError);
    }

    await supabaseAdmin
      .from('delivery_notes')
      .update({ child_bl_id: followUpBL.id })
      .eq('id', deliveryNote.id);

    return {
      followUpBlId: followUpBL.id,
      followUpBlNumber: followUpBL.bl_number,
      boItemCount: boItems.length,
    };
  } catch (boError) {
    console.error('Erreur gestion backorder:', boError);
    return null;
  }
}

async function attachPdfToPurchaseOrder(supabaseAdmin, deliveryNote, pdfBase64) {
  if (!deliveryNote.linked_po_id || !pdfBase64) return;
  try {
    const { data: purchaseOrder } = await supabaseAdmin
      .from('purchase_orders')
      .select('files')
      .eq('id', deliveryNote.linked_po_id)
      .single();

    const newFile = {
      id: Date.now(),
      name: `BL-${deliveryNote.bl_number}.pdf`,
      data: pdfBase64,
      type: 'application/pdf',
      size: pdfBase64.length,
      uploadDate: new Date().toISOString(),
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

/**
 * Finalise un BL déjà passé en `signed` (par signature OU sans signature):
 * inventaire → BA lié → backorder → courriel (sent / pending_send) → PDF joint au BA.
 *
 * @param {object} supabaseAdmin
 * @param {object} deliveryNote - BL chargé par loadDeliveryNote() APRÈS la mise à jour du statut
 * @param {object} [options]
 * @param {boolean} [options.requireSignature=true] - false pour l'expédition sans signature
 * @returns {Promise<{status: string, autoSendResult: object, backorder: object|null}>}
 */
export async function finalizeDeliveryNote(supabaseAdmin, deliveryNote, options = {}) {
  const { requireSignature = true } = options;
  const deliveryNoteId = deliveryNote.id;

  await applyInventory(supabaseAdmin, deliveryNote);
  const backorder = await createBackorderFollowUp(supabaseAdmin, deliveryNote);

  const autoSendCheck = checkCanAutoSend(deliveryNote, { requireSignature });
  if (!autoSendCheck.canSend) {
    await setPendingSend(supabaseAdmin, deliveryNoteId);
    return {
      status: 'pending_send',
      autoSendResult: { success: false, needsManualSend: true, reason: autoSendCheck.reason },
      backorder,
    };
  }

  let recipientEmails = [];
  if (Array.isArray(deliveryNote.recipient_emails) && deliveryNote.recipient_emails.length > 0) {
    recipientEmails = deliveryNote.recipient_emails.filter(e => !String(e).startsWith('__fields:'));
  }
  if (process.env.COMPANY_EMAIL && !recipientEmails.includes(process.env.COMPANY_EMAIL)) {
    recipientEmails.push(process.env.COMPANY_EMAIL);
  }

  if (recipientEmails.length === 0) {
    await setPendingSend(supabaseAdmin, deliveryNoteId);
    return {
      status: 'pending_send',
      autoSendResult: { success: false, needsManualSend: true, reason: 'Aucun email configuré' },
      backorder,
    };
  }

  const emailService = new DeliveryNoteEmailService();
  const result = await emailService.sendDeliveryNoteEmail(deliveryNote, {
    sendToBureau: true,
    clientEmail: recipientEmails,
  });

  if (!result.success) {
    await setPendingSend(supabaseAdmin, deliveryNoteId);
    return {
      status: 'pending_send',
      autoSendResult: { success: false, needsManualSend: true, error: result.error },
      backorder,
    };
  }

  // delivery_notes n'a PAS de colonnes email_* (voir 1.2.0): statut seul, vérifié
  const { error: updateSentError } = await supabaseAdmin
    .from('delivery_notes')
    .update({ status: 'sent' })
    .eq('id', deliveryNoteId);
  if (updateSentError) {
    console.error('Erreur update statut sent:', updateSentError.message);
  }

  // Journal des envois: identifiant Resend + destinataires (suivi de livraison)
  const journal = await recordEmailSend(supabaseAdmin, {
    documentType: 'delivery_note',
    documentId: deliveryNoteId,
    documentNumber: deliveryNote.bl_number,
    clientId: deliveryNote.client_id,
    clientName: deliveryNote.client?.name || deliveryNote.client_name || null,
    recipients: recipientEmails,
    subject: `Bon de Livraison ${deliveryNote.bl_number}`,
    resendId: result.messageId || null,
  });

  await attachPdfToPurchaseOrder(supabaseAdmin, deliveryNote, result.pdfBase64);

  return {
    status: 'sent',
    autoSendResult: {
      success: true,
      messageId: result.messageId,
      resendId: result.messageId || null,
      sentTo: recipientEmails.join(', '),
      statusUpdated: !updateSentError,
      journalWarning: journalWarning(journal, `le BL ${deliveryNote.bl_number}`),
    },
    backorder,
  };
}
