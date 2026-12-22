/**
 * @file app/api/invoices/[id]/send-email/route.js
 * @description Envoi d'une facture par email au client avec PDF en pièce jointe
 *              - Génère le PDF facture via jsPDF + pdf-common.js
 *              - Upload le PDF dans Supabase Storage (bucket invoices)
 *              - Sauvegarde pdf_url dans la table invoices
 *              - Envoie par Resend au client (cascade email)
 *              - Met à jour le statut de la facture à 'sent'
 * @version 1.10.0
 * @date 2026-12-22
 * @changelog
 *   1.10.0 - Suivi de livraison: courriel journalisé dans `email_sends` avec l'identifiant Resend
 *            (lib/services/email-log.js; erreur d'insert vérifiée et remontée dans `warning`); réponse
 *            `email_send` { resend_id, journal_warning } pour le suivi à l'écran (EmailDeliveryStatus)
 *   1.9.0 - Mode pdf_only: génère le PDF + upload Storage et retourne pdf_url SANS courriel et
 *           SANS toucher au statut ni à pdf_url de la facture (dossier BA → « Générer le PDF »
 *           d'une facture brouillon ou d'une ancienne facture dont le PDF n'est pas en Storage)
 *   1.8.0 - Conditions de paiement unifiées (lib/constants/paymentTerms): « Échéance: » dans
 *           l'en-tête du PDF (sous « Termes: ») et mention « Intérêts de 18 %/an (1,5 %/mois)
 *           sur tout solde en souffrance après l'échéance. » en pied de facture (taux des
 *           Paramètres) + même mention dans le courriel. Texte en noir pur (règle PDF client)
 *   1.7.0 - La mise à jour du statut (sent/sent_at/pdf_url) après l'envoi est vérifiée
 *           et retentée (2 tentatives). Si elle échoue encore, la réponse reste
 *           success:true (le courriel EST parti) mais porte status_updated:false +
 *           warning « ne pas renvoyer » (avant: échec DB avalé → facture affichée
 *           « brouillon » alors que le client et le bureau l'ont reçue)
 *   1.6.0 - Affichage signataire + date de signature sur le PDF (si disponible)
 *   1.5.0 - Message de confirmation explicite incluant la copie au bureau (CC COMPANY_EMAIL)
 *   1.4.0 - Ajout avis no-reply Resend (sous "N'hésitez pas à nous contacter")
 *           + lien de contact cliquable (mailto) dans le pied de page du courriel
 *   1.3.0 - Ajout mode print_only: génère PDF + upload Storage + marque envoyée
 *           sans envoyer d'email (pour clients sans adresse email / envoi postal)
 *           Ajout source_description (work_description/delivery_description) sur PDF
 *   1.2.0 - Ajustements PDF: labels BT/BL, référence BA, suppression N° et DÉTAILS,
 *           TPS/TVQ numbers au bas, message propriété configurable
 *   1.1.0 - Ajout upload PDF vers Supabase Storage + pdf_url
 *   1.0.0 - Version initiale (Phase B Facturation MVP)
 */

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../../../lib/supabaseAdmin';
import { recordEmailSend, journalWarning } from '../../../../../lib/services/email-log';
import { getRequestUser } from '../../../../../lib/auth/server';

const { Resend } = require('resend');
const { jsPDF } = require('jspdf');
require('jspdf-autotable');
const fs = require('fs');
const path = require('path');
const pdfCommon = require('../../../../../lib/services/pdf-common');
const { lateInterestNotice } = require('../../../../../lib/constants/paymentTerms');

const resend = new Resend(process.env.RESEND_API_KEY);

// Charger le logo
let LOGO_BASE64 = null;
try {
  const logoPath = path.join(process.cwd(), 'public', 'logo.png');
  const logoBuffer = fs.readFileSync(logoPath);
  LOGO_BASE64 = `data:image/png;base64,${logoBuffer.toString('base64')}`;
} catch (error) {
  console.warn('Logo non trouvé:', error.message);
}

/**
 * Génère le PDF d'une facture
 */
function generateInvoicePDF(invoice, settings) {
  const doc = new jsPDF({ format: 'letter' });

  // ---- EN-TÊTE ----
  // Label basé sur le type de source (BT ou BL)
  const sourceLabel = invoice.source_type === 'work_order' ? 'Bon de Travail:' : 'Bon de Livraison:';

  const headerFields = [
    { value: invoice.invoice_number },
    { label: 'Date:', value: pdfCommon.formatDate(invoice.invoice_date) },
    { label: sourceLabel, value: invoice.source_number || '' },
    { label: 'Référence:', value: invoice.po_number || '________________' },
  ];

  if (invoice.payment_terms) {
    headerFields.push({ label: 'Termes:', value: invoice.payment_terms, bold: false });
  }
  if (invoice.due_date) {
    headerFields.push({ label: 'Échéance:', value: pdfCommon.formatDate(invoice.due_date), bold: false });
  }

  let y = pdfCommon.drawHeader(doc, LOGO_BASE64, {
    title: 'FACTURE',
    warningLabel: invoice.is_prix_jobe ? 'PRIX FORFAITAIRE' : null,
    fields: headerFields,
  });

  // ---- FACTURER À ----
  y = pdfCommon.drawTwoColumns(doc, y, {
    left: {
      title: 'FACTURER À',
      lines: [
        invoice.client_name || '',
        invoice.client_address || '',
      ].filter(Boolean),
    },
    separator: true,
  });

  // ---- DESCRIPTION (work_description / delivery_description) ----
  if (invoice.source_description) {
    y = pdfCommon.checkPageBreak(doc, y, 15);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(51, 51, 51);
    doc.text('Description:', pdfCommon.PAGE.margin.left, y);
    y += 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(pdfCommon.FONT.body);
    doc.setTextColor(0, 0, 0);
    const descLines = doc.splitTextToSize(invoice.source_description, pdfCommon.CONTENT_WIDTH);
    doc.text(descLines, pdfCommon.PAGE.margin.left, y);
    y += descLines.length * 4.5 + 4;
  }

  // ---- TABLE DES ARTICLES ----
  const lineItems = invoice.line_items || [];

  if (lineItems.length > 0) {
    const columns = [
      { header: 'DESCRIPTION', dataKey: 'description' },
      { header: 'QTÉ', dataKey: 'quantity' },
      { header: 'PRIX UNIT.', dataKey: 'unit_price' },
      { header: 'TOTAL', dataKey: 'total' },
    ];

    const body = lineItems.map(line => ({
      description: line.description || '',
      quantity: line.quantity != null ? String(line.quantity) : '',
      unit_price: line.unit_price != null ? pdfCommon.formatCurrency(line.unit_price) : '',
      total: line.total != null ? pdfCommon.formatCurrency(line.total) : '',
    }));

    const columnStyles = {
      description: { cellWidth: 'auto' },
      quantity: { cellWidth: 18, halign: 'center' },
      unit_price: { cellWidth: 25, halign: 'right' },
      total: { cellWidth: 28, halign: 'right' },
    };

    y = pdfCommon.drawMaterialsTable(doc, y, {
      title: null,
      columns,
      body,
      columnStyles,
    });
  }

  // ---- TOTAUX ----
  const tpsLabel = `TPS (${invoice.tps_rate || 5}%)`;
  const tvqLabel = `TVQ (${invoice.tvq_rate || 9.975}%)`;

  y = pdfCommon.checkPageBreak(doc, y, 55);

  const rightX = pdfCommon.PAGE.width - pdfCommon.PAGE.margin.right;
  const labelX = rightX - 65;
  const leftX = pdfCommon.PAGE.margin.left;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(pdfCommon.FONT.body);
  doc.setTextColor(0, 0, 0);

  // Sous-total
  doc.text('Sous-total:', labelX, y);
  doc.text(pdfCommon.formatCurrency(invoice.subtotal), rightX, y, { align: 'right' });
  y += 6;

  // TPS — numéro TPS à gauche, montant à droite
  if (settings && settings.invoice_tps_number) {
    doc.setFontSize(8);
    doc.setTextColor(0, 0, 0);
    doc.text(`TPS: ${settings.invoice_tps_number}`, leftX, y);
    doc.setTextColor(0, 0, 0);
    doc.setFontSize(pdfCommon.FONT.body);
  }
  doc.text(tpsLabel + ':', labelX, y);
  doc.text(pdfCommon.formatCurrency(invoice.tps_amount), rightX, y, { align: 'right' });
  y += 6;

  // TVQ — numéro TVQ à gauche, montant à droite
  if (settings && settings.invoice_tvq_number) {
    doc.setFontSize(8);
    doc.setTextColor(0, 0, 0);
    doc.text(`TVQ: ${settings.invoice_tvq_number}`, leftX, y);
    doc.setTextColor(0, 0, 0);
    doc.setFontSize(pdfCommon.FONT.body);
  }
  doc.text(tvqLabel + ':', labelX, y);
  doc.text(pdfCommon.formatCurrency(invoice.tvq_amount), rightX, y, { align: 'right' });
  y += 6;

  // Ligne séparatrice
  doc.setLineWidth(0.5);
  doc.line(labelX, y, rightX, y);
  y += 6;

  // TOTAL
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('TOTAL:', labelX, y);
  doc.text(pdfCommon.formatCurrency(invoice.total), rightX, y, { align: 'right' });
  y += 12;

  // ---- SIGNATAIRE ----
  if (invoice.client_signature_name) {
    y = pdfCommon.checkPageBreak(doc, y, 10);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(0, 0, 0);
    let signLine = `Signé par : ${invoice.client_signature_name}`;
    if (invoice.signature_timestamp) {
      const sigDate = new Date(invoice.signature_timestamp).toLocaleDateString('fr-CA', {
        timeZone: 'America/Toronto',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
      signLine += `, en date du ${sigDate}`;
    }
    doc.text(signLine, pdfCommon.PAGE.margin.left, y);
    y += 7;
    doc.setTextColor(0, 0, 0);
  }

  // ---- NOTE DE PIED ----
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(pdfCommon.FONT.body);

  if (invoice.notes) {
    y = pdfCommon.checkPageBreak(doc, y, 20);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    const noteLines = doc.splitTextToSize(invoice.notes, pdfCommon.CONTENT_WIDTH);
    doc.text(noteLines, pdfCommon.PAGE.margin.left, y);
    y += noteLines.length * 4 + 5;
  }

  // Conditions de paiement: mention d'intérêts (même phrase que soumission/BL/état de compte)
  const interestNotice = lateInterestNotice(settings?.late_interest_annual_rate);
  if (interestNotice) {
    y = pdfCommon.checkPageBreak(doc, y, 12);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(0, 0, 0);
    const interestLines = doc.splitTextToSize(interestNotice, pdfCommon.CONTENT_WIDTH);
    doc.text(interestLines, pdfCommon.PAGE.margin.left, y);
    y += interestLines.length * 4 + 3;
  }

  // Note de pied de facture (settings)
  if (settings && settings.invoice_footer_note) {
    y = pdfCommon.checkPageBreak(doc, y, 15);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(0, 0, 0);
    const footerLines = doc.splitTextToSize(settings.invoice_footer_note, pdfCommon.CONTENT_WIDTH);
    doc.text(footerLines, pdfCommon.PAGE.margin.left, y);
    y += footerLines.length * 4 + 3;
  }

  // Message de propriété (settings)
  if (settings && settings.invoice_ownership_note) {
    y = pdfCommon.checkPageBreak(doc, y, 15);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(0, 0, 0);
    const ownershipLines = doc.splitTextToSize(settings.invoice_ownership_note, pdfCommon.CONTENT_WIDTH);
    doc.text(ownershipLines, pdfCommon.PAGE.margin.left, y);
  }

  // ---- FOOTER (toutes les pages) ----
  pdfCommon.drawFooter(doc);

  return doc.output('arraybuffer');
}

/**
 * POST /api/invoices/[id]/send-email
 * Envoie la facture par email au client
 */
export async function POST(request, { params }) {
  try {
    const { id } = params;
    const body = await request.json();
    const { emails: customEmails, print_only, show_signature, pdf_only } = body;
    const skipEmail = Boolean(print_only || pdf_only);

    // 1. Récupérer la facture
    const { data: invoice, error: invoiceError } = await supabaseAdmin
      .from('invoices')
      .select(`
        *,
        client:clients(id, name, email, email_admin, email_billing, email_2)
      `)
      .eq('id', parseInt(id))
      .single();

    if (invoiceError || !invoice) {
      return NextResponse.json(
        { success: false, error: 'Facture non trouvée' },
        { status: 404 }
      );
    }

    // 2. Récupérer les settings pour TPS/TVQ numbers et footer
    const { data: settings } = await supabaseAdmin
      .from('settings')
      .select('*')
      .eq('id', 1)
      .single();

    // 2b. Récupérer le numéro de BA et la description du BT/BL source
    if (invoice.source_type && invoice.source_id) {
      const sourceTable = invoice.source_type === 'work_order' ? 'work_orders' : 'delivery_notes';
      const descField = invoice.source_type === 'work_order' ? 'work_description' : 'delivery_description';
      const { data: sourceDoc } = await supabaseAdmin
        .from(sourceTable)
        .select(`linked_po_id, ${descField}, client_signature_name, signature_timestamp`)
        .eq('id', invoice.source_id)
        .single();

      if (sourceDoc) {
        // Description du BT/BL
        invoice.source_description = sourceDoc[descField] || null;
        invoice.client_signature_name = sourceDoc.client_signature_name || null;
        invoice.signature_timestamp = sourceDoc.signature_timestamp || null;

        if (sourceDoc.linked_po_id) {
          const { data: po } = await supabaseAdmin
            .from('purchase_orders')
            .select('po_number')
            .eq('id', sourceDoc.linked_po_id)
            .single();
          invoice.po_number = po?.po_number || null;
        }
      }
    }

    // 3. Déterminer les adresses email (cascade) — sauf en mode print_only
    let emailAddresses = [];
    let resendId = null;
    let emailJournal = null;

    if (!skipEmail) {
      if (customEmails && customEmails.length > 0) {
        emailAddresses = customEmails;
      } else {
        const client = invoice.client;
        if (client) {
          if (client.email_billing) emailAddresses.push(client.email_billing);
          else if (client.email_admin) emailAddresses.push(client.email_admin);
          else if (client.email) emailAddresses.push(client.email);
          else if (client.email_2) emailAddresses.push(client.email_2);
        }
      }

      if (emailAddresses.length === 0) {
        return NextResponse.json(
          { success: false, error: 'Aucune adresse email disponible pour ce client. Utilisez "Imprimer" pour générer le PDF sans envoi email.' },
          { status: 400 }
        );
      }
    }

    // 4. Générer le PDF
    // show_signature: undefined = non fourni (ancien code) → on affiche si signataire présent
    // show_signature: false → on masque même si signataire présent
    if (show_signature === false) {
      invoice.client_signature_name = null;
      invoice.signature_timestamp = null;
    }
    const pdfBuffer = generateInvoicePDF(invoice, settings);
    const pdfBufferNode = Buffer.from(pdfBuffer);

    // 5. Upload PDF dans Supabase Storage (bucket 'invoices')
    let pdfUrl = null;
    try {
      const invoiceDate = invoice.invoice_date || new Date().toISOString().split('T')[0];
      const [year, month] = invoiceDate.split('-');
      const storagePath = `${year}/${month}/facture-${invoice.invoice_number}.pdf`;

      const { data: uploadData, error: uploadError } = await supabaseAdmin
        .storage
        .from('invoices')
        .upload(storagePath, pdfBufferNode, {
          contentType: 'application/pdf',
          upsert: true,
        });

      if (uploadError) {
        // Log mais ne pas bloquer l'envoi email
        console.error('Erreur upload PDF Storage:', uploadError.message);
      } else {
        // Générer l'URL signée (valide 10 ans = accès permanent via l'app)
        const { data: urlData } = await supabaseAdmin
          .storage
          .from('invoices')
          .createSignedUrl(storagePath, 60 * 60 * 24 * 365 * 10);

        pdfUrl = urlData?.signedUrl || null;
        console.log('PDF uploadé:', storagePath);
      }
    } catch (storageErr) {
      console.error('Erreur Storage (non bloquante):', storageErr.message);
    }

    // 6. Envoyer l'email (sauf en mode print_only / pdf_only)
    if (!skipEmail) {
      const companyName = pdfCommon.COMPANY.name;
      const fromEmail = process.env.RESEND_FROM_EMAIL || 'noreply@servicestmt.com';

      const htmlContent = `
        <!DOCTYPE html>
        <html>
        <body style="font-family: Arial, sans-serif; margin: 0; padding: 20px; background-color: #f5f5f5;">
          <div style="max-width: 600px; margin: 0 auto; background: white; padding: 30px; border-radius: 8px;">
            <h2 style="color: #333; margin-bottom: 20px;">Facture ${invoice.invoice_number}</h2>
            <p>Bonjour,</p>
            <p>Veuillez trouver ci-joint la facture <strong>${invoice.invoice_number}</strong>
               d'un montant de <strong>${Number(invoice.total).toFixed(2)} $</strong>
               en référence au document <strong>${invoice.source_number}</strong>.</p>
            ${invoice.payment_terms ? `<p><strong>Conditions:</strong> ${invoice.payment_terms}</p>` : ''}
            ${invoice.due_date ? `<p><strong>Échéance:</strong> ${invoice.due_date}</p>` : ''}
            ${lateInterestNotice(settings?.late_interest_annual_rate)
              ? `<p style="font-size: 13px; color: #555;">${lateInterestNotice(settings?.late_interest_annual_rate)}</p>`
              : ''}
            <p>N'hésitez pas à nous contacter pour toute question.</p>
            <p style="color: #999; font-size: 13px; font-style: italic; margin: 20px 0 0;">
              Ne pas répondre à ce courriel.<br>
              Pour nous contacter, utilisez le lien ci-dessous.
            </p>
            <hr style="border: none; border-top: 1px solid #ddd; margin: 20px 0;">
            <p style="color: #666; font-size: 13px;">
              ${companyName}<br>
              ${pdfCommon.COMPANY.address}, ${pdfCommon.COMPANY.city}<br>
              Tél: ${pdfCommon.COMPANY.phone}<br>
              <a href="mailto:${pdfCommon.COMPANY.email}" style="color: #2563eb;">${pdfCommon.COMPANY.email}</a>
            </p>
          </div>
        </body>
        </html>
      `;

      const emailConfig = {
        from: `${companyName} <${fromEmail}>`,
        to: emailAddresses,
        subject: `Facture ${invoice.invoice_number} — ${companyName}`,
        html: htmlContent,
        attachments: [{
          filename: `Facture_${invoice.invoice_number}.pdf`,
          content: pdfBufferNode,
          contentType: 'application/pdf',
        }],
      };

      // CC au bureau
      if (process.env.COMPANY_EMAIL) {
        emailConfig.cc = [process.env.COMPANY_EMAIL];
      }

      const result = await resend.emails.send(emailConfig);

      if (result.error) {
        console.error('Erreur envoi email Resend:', result.error);
        return NextResponse.json(
          { success: false, error: `Erreur envoi email: ${result.error.message}` },
          { status: 500 }
        );
      }

      // Journal des envois (suivi de livraison par identifiant Resend; erreur VÉRIFIÉE)
      resendId = result.data?.id || null;
      const user = await getRequestUser().catch(() => null);
      emailJournal = await recordEmailSend(supabaseAdmin, {
        documentType: 'invoice',
        documentId: parseInt(id),
        documentNumber: invoice.invoice_number,
        clientId: invoice.client_id,
        clientName: invoice.client_name,
        recipients: emailAddresses,
        cc: emailConfig.cc || [],
        subject: emailConfig.subject,
        resendId,
        userId: user?.id || null,
      });
    }

    // 6b. Mode pdf_only: PDF généré/stocké, facture intacte (statut + pdf_url inchangés)
    if (pdf_only) {
      if (!pdfUrl) {
        return NextResponse.json(
          { success: false, error: `PDF de la facture ${invoice.invoice_number} généré mais non stocké (Supabase Storage indisponible). Réessayez.` },
          { status: 500 }
        );
      }
      return NextResponse.json({
        success: true,
        message: `PDF de la facture ${invoice.invoice_number} généré`,
        pdf_url: pdfUrl,
        pdf_only: true,
      });
    }

    // 7. Mettre à jour le statut de la facture + pdf_url
    const updateData = {
      status: 'sent',
      sent_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    if (pdfUrl) {
      updateData.pdf_url = pdfUrl;
    }

    // Le courriel est déjà parti: cette écriture doit être vérifiée, sinon la facture
    // reste « brouillon » à l'écran alors que le client l'a reçue (→ risque de renvoi).
    let statusUpdated = false;
    let updateErrMsg = null;
    for (let attempt = 1; attempt <= 2 && !statusUpdated; attempt++) {
      const { data: updated, error: updErr } = await supabaseAdmin
        .from('invoices')
        .update(updateData)
        .eq('id', parseInt(id))
        .select('id');
      if (updErr) {
        updateErrMsg = updErr.message;
        console.error(`Mise à jour statut facture ${invoice.invoice_number} (tentative ${attempt}):`, updErr);
      } else if (!updated || updated.length === 0) {
        updateErrMsg = 'aucune ligne modifiée';
      } else {
        statusUpdated = true;
      }
    }

    const journalWarn = skipEmail ? null : journalWarning(emailJournal, `la facture ${invoice.invoice_number}`);
    const warning = statusUpdated
      ? journalWarn
      : `Le courriel de la facture ${invoice.invoice_number} a bien été ENVOYÉ, mais la base de données n'a pas enregistré le statut « envoyée » (${updateErrMsg || 'erreur inconnue'}). NE PAS renvoyer la facture: attendez que la base réponde, puis utilisez « Actualiser » (le statut sera corrigé à la prochaine sauvegarde/impression).`;

    if (print_only) {
      return NextResponse.json({
        success: true,
        message: `Facture ${invoice.invoice_number} prête pour impression`,
        pdf_url: pdfUrl,
        print_only: true,
        status_updated: statusUpdated,
        warning: statusUpdated ? null : `PDF généré, mais la base de données n'a pas enregistré le statut « envoyée » (${updateErrMsg || 'erreur inconnue'}). Réessayez « Imprimer » quand la base répond.`,
      });
    }

    const ccNote = process.env.COMPANY_EMAIL ? ` (copie au bureau: ${process.env.COMPANY_EMAIL})` : '';
    return NextResponse.json({
      success: true,
      message: `Facture ${invoice.invoice_number} envoyée à ${emailAddresses.join(', ')}${ccNote}`,
      sentTo: emailAddresses,
      cc: process.env.COMPANY_EMAIL || null,
      status_updated: statusUpdated,
      warning,
      email_send: {
        resend_id: resendId,
        journal_saved: !!emailJournal?.ok,
        journal_warning: journalWarn,
        document_label: `Facture ${invoice.invoice_number}`,
      },
    });

  } catch (error) {
    console.error('Erreur API invoices send-email:', error);
    return NextResponse.json(
      { success: false, error: 'Erreur serveur', details: error.message },
      { status: 500 }
    );
  }
}
