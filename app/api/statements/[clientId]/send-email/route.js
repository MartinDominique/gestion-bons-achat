/**
 * @file app/api/statements/[clientId]/send-email/route.js
 * @description Génère et envoie l'état de compte d'un client (PDF) par courriel.
 *              - Construit le relevé (factures impayées, crédits, paiements, intérêts, aging)
 *              - Génère le PDF via jsPDF + pdf-common.js
 *              - Upload dans Supabase Storage (bucket 'invoices', préfixe statements/)
 *              - print_only: retourne l'URL du PDF sans envoyer de courriel (aperçu)
 *              - Sinon envoie via Resend aux adresses sélectionnées (cascade email_billing)
 *              - Body as_of (YYYY-MM-DD): relevé à une date passée (ex. fin juillet);
 *                exclut les factures émises après cette date et les paiements postérieurs
 *              - Body include_interest (défaut true): à false, aucun intérêt de retard n'est
 *                facturé ni mentionné (PDF + courriel) — geste commercial pour un bon client
 *              - Body save_to_client (défaut true): une adresse saisie à la volée est
 *                enregistrée au dossier client (email_admin s'il est vide, sinon
 *                additional_emails) pour être proposée aux prochains envois
 *              - Historique: chaque envoi RÉUSSI est enregistré dans `statement_sends`
 *                (snapshot figé: date du relevé, destinataires, solde, intérêts facturés ou
 *                non, factures incluses avec leur retard, chemin du PDF horodaté). Un aperçu
 *                n'est jamais enregistré. Lu par /api/statements/[clientId]/history
 * @version 1.10.0
 * @date 2026-12-22
 * @changelog
 *   1.10.0 - Suivi de livraison: courriel journalisé dans `email_sends` avec l'identifiant Resend
 *            (document = ligne statement_sends; lib/services/email-log.js); réponse `email_send`
 *   1.9.0 - Historique des relevés envoyés: ligne `statement_sends` écrite après l'envoi Resend
 *           (best-effort: un raté d'écriture n'annule pas l'envoi, `history_saved:false` +
 *           warning renvoyés); PDF d'un envoi réel stocké sous un nom horodaté (plus d'écrasement
 *           entre deux envois du même jour), l'aperçu garde son chemin habituel (écrasé)
 *   1.8.0 - Compte payeur commun: relevé combiné des fiches regroupées (un seul nom);
 *           une adresse saisie à la volée est enregistrée sur la fiche PAYEUR, et les
 *           courriels des autres fiches du groupe ne sont pas ré-enregistrés en double
 *   1.7.0 - Colonne « INTÉRÊTS » par facture dans le tableau du PDF (visible seulement si des
 *           intérêts sont facturés): le client voit l'intérêt de chaque facture en retard;
 *           le total des intérêts reste au sommaire sous le solde. « - » sur un crédit
 *   1.6.0 - En-tête PDF: « Conditions: Net 30 jours » (fiche client, sinon Paramètres);
 *           avis d'intérêts remplacé par la phrase partagée lateInterestNotice()
 *           (« Intérêts de 18 %/an (1,5 %/mois) sur tout solde en souffrance après
 *           l'échéance. ») — identique à la soumission, la facture et le BL; notes de pied
 *           en noir pur (règle PDF client, le gris s'imprime mal)
 *   1.5.0 - Notes de crédit (factures à total négatif) portées au relevé: ligne marquée
 *           « CRÉDIT », montants négatifs lisibles (-$X), sommaire Factures/Crédits,
 *           et courriel adapté quand le compte est soldé ou créditeur
 *   1.4.0 - Enregistrement au dossier client des adresses ajoutées à la volée
 *           (save_to_client) + retour de la liste des adresses ajoutées
 *   1.3.0 - Intérêts de retard optionnels (include_interest): total = solde des factures,
 *           ni ligne d'intérêts ni avis de taux dans le PDF, ni mention dans le courriel
 *   1.2.0 - Date du relevé (as_of): aperçu et courriel générés à la date choisie à l'écran
 *           (construction du relevé partagée via lib/services/statement-data.js)
 *   1.1.0 - Message de confirmation explicite incluant la copie au bureau (CC COMPANY_EMAIL)
 *   1.0.0 - Version initiale (module État de compte client)
 */

import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../../../lib/supabaseAdmin';
import { buildStatement } from '../../../../../lib/services/statement-data';
import { lateInterestNotice } from '../../../../../lib/constants/paymentTerms';
import { getRequestUser } from '../../../../../lib/auth/server';
import { recordEmailSend, journalWarning } from '../../../../../lib/services/email-log';

const { Resend } = require('resend');
const { jsPDF } = require('jspdf');
require('jspdf-autotable');
const fs = require('fs');
const path = require('path');
const pdfCommon = require('../../../../../lib/services/pdf-common');

const resend = new Resend(process.env.RESEND_API_KEY);

// Charger le logo (serveur)
let LOGO_BASE64 = null;
try {
  const logoPath = path.join(process.cwd(), 'public', 'logo.png');
  const logoBuffer = fs.readFileSync(logoPath);
  LOGO_BASE64 = `data:image/png;base64,${logoBuffer.toString('base64')}`;
} catch (error) {
  console.warn('Logo non trouvé:', error.message);
}

/**
 * Montant pour le PDF: le signe précède le symbole ($-1200.00 est illisible sur un relevé).
 * @param {number} amount
 * @returns {string} ex: '$1200.00' ou '-$1200.00'
 */
function money(amount) {
  const n = parseFloat(amount) || 0;
  return (n < 0 ? '-' : '') + pdfCommon.formatCurrency(Math.abs(n));
}

const MONTHS_FR = ['', 'jan.', 'fév.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
function formatDateFr(dateStr) {
  if (!dateStr) return '-';
  const [y, m, d] = dateStr.split('-');
  return `${parseInt(d)} ${MONTHS_FR[parseInt(m)]} ${y}`;
}

/**
 * Enregistre au dossier client les adresses utilisées qui n'y figurent pas encore.
 * - Remplit `email_admin` s'il est vide (première adresse seulement)
 * - Sinon ajoute à `additional_emails` (liste illimitée, libellée « Administration »)
 *
 * Best-effort: un échec n'empêche jamais l'envoi du relevé.
 *
 * @returns {Promise<string[]>} adresses effectivement ajoutées au dossier
 */
async function saveNewEmailsToClient(clientId, client, usedEmails, groupEmails = []) {
  const norm = (e) => String(e || '').trim().toLowerCase();

  const existing = new Set(
    [client.email, client.email_2, client.email_3, client.email_admin, client.email_billing]
      .concat((client.additional_emails || []).map(a => a?.email))
      .concat((groupEmails || []).map(a => a?.email))
      .filter(Boolean)
      .map(norm)
  );

  // Dédoublonner les nouvelles adresses entre elles
  const fresh = [];
  for (const e of usedEmails) {
    const n = norm(e);
    if (!n || existing.has(n)) continue;
    existing.add(n);
    fresh.push(String(e).trim());
  }
  if (fresh.length === 0) return [];

  const updates = {};
  const additional = Array.isArray(client.additional_emails) ? [...client.additional_emails] : [];
  let remaining = fresh;

  // Champ Administration vide: la première adresse y va
  if (!client.email_admin) {
    updates.email_admin = fresh[0];
    remaining = fresh.slice(1);
  }
  for (const e of remaining) {
    additional.push({ email: e, label: 'Administration' });
  }
  if (additional.length !== (client.additional_emails || []).length) {
    updates.additional_emails = additional;
  }

  if (Object.keys(updates).length === 0) return [];

  const { error } = await supabaseAdmin
    .from('clients')
    .update(updates)
    .eq('id', parseInt(clientId));

  if (error) {
    console.error('Enregistrement des courriels au dossier client échoué:', error.message);
    return [];
  }
  return fresh;
}

/**
 * Génère le PDF de l'état de compte.
 */
function generateStatementPDF(statement) {
  const { client, invoices: lines, aging, totals, interestRate, statementDate, settings, paymentTerms } = statement;
  // Intérêts facturés? (case décochée à l'écran => relevé totalement muet sur les intérêts)
  const chargeInterest = statement.chargeInterest !== false;
  const doc = new jsPDF({ format: 'letter', unit: 'mm' });

  let y = pdfCommon.drawHeader(doc, LOGO_BASE64, {
    title: 'ÉTAT DE COMPTE',
    fields: [
      { label: 'Date du relevé:', value: pdfCommon.formatDate(statementDate) },
      { label: 'Conditions:', value: paymentTerms || '', bold: false },
      { label: 'Factures dues:', value: String(totals.open_count ?? lines.length) },
      ...(totals.credit_count > 0
        ? [{ label: 'Crédits:', value: String(totals.credit_count) }]
        : []),
    ],
  });

  // ---- RELEVÉ POUR ----
  y = pdfCommon.drawTwoColumns(doc, y, {
    left: {
      title: 'RELEVÉ POUR',
      lines: [
        client.name || '',
        client.company && client.company !== client.name ? client.company : null,
        client.address || '',
      ].filter(Boolean),
    },
    separator: true,
  });

  // ---- TABLEAU DES FACTURES ----
  // Colonne intérêts par facture: seulement si des intérêts sont réclamés sur ce relevé
  const showInterestColumn = chargeInterest && totals.interest > 0;
  const columns = [
    { header: 'FACTURE', dataKey: 'number' },
    { header: 'RÉF.', dataKey: 'ref' },
    { header: 'DATE', dataKey: 'date' },
    { header: 'ÉCHÉANCE', dataKey: 'due' },
    { header: 'RETARD', dataKey: 'overdue' },
    { header: 'TOTAL', dataKey: 'total' },
    { header: 'PAYÉ', dataKey: 'paid' },
    { header: 'SOLDE', dataKey: 'balance' },
    ...(showInterestColumn ? [{ header: 'INTÉRÊTS', dataKey: 'interest' }] : []),
  ];

  const body = lines.map(l => ({
    number: l.invoice_number,
    ref: l.source_number || '',
    date: pdfCommon.formatDate(l.invoice_date),
    // Une note de crédit n'a ni échéance à réclamer ni retard: elle réduit le solde
    due: l.is_credit ? '-' : pdfCommon.formatDate(l.due_date),
    overdue: l.is_credit ? 'CRÉDIT' : (l.days_overdue > 0 ? `${l.days_overdue} j` : '-'),
    total: money(l.total),
    paid: money(l.amount_paid),
    balance: money(l.balance),
    interest: (l.is_credit || !(l.interest > 0)) ? '-' : money(l.interest),
  }));

  body.push({
    number: '',
    ref: '',
    date: '',
    due: '',
    overdue: 'TOTAL',
    total: '',
    paid: '',
    balance: money(totals.balance),
    interest: money(totals.interest),
  });

  doc.autoTable({
    startY: y,
    columns,
    body,
    theme: 'grid',
    tableWidth: pdfCommon.CONTENT_WIDTH,
    styles: {
      fontSize: 8,
      cellPadding: { top: 1.8, right: 2, bottom: 1.8, left: 2 },
      lineColor: pdfCommon.COLORS.black,
      lineWidth: 0.2,
      textColor: pdfCommon.COLORS.black,
      font: 'helvetica',
      overflow: 'linebreak',
      valign: 'middle',
    },
    headStyles: {
      fillColor: pdfCommon.COLORS.headerBg,
      textColor: pdfCommon.COLORS.black,
      fontStyle: 'bold',
      halign: 'center',
      fontSize: 8,
    },
    columnStyles: {
      number: { cellWidth: showInterestColumn ? 18 : 22, halign: 'center', font: 'courier' },
      ref: { cellWidth: 24, halign: 'center', font: 'courier' },
      date: { cellWidth: showInterestColumn ? 20 : 24, halign: 'center' },
      due: { cellWidth: showInterestColumn ? 20 : 24, halign: 'center' },
      overdue: { cellWidth: 18, halign: 'center' },
      total: { cellWidth: 'auto', halign: 'right', font: 'courier' },
      paid: { cellWidth: 'auto', halign: 'right', font: 'courier' },
      balance: { cellWidth: 'auto', halign: 'right', font: 'courier' },
      interest: { cellWidth: 'auto', halign: 'right', font: 'courier' },
    },
    margin: { left: pdfCommon.PAGE.margin.left, right: pdfCommon.PAGE.margin.right },
    showHead: 'everyPage',
    didParseCell: function (data) {
      if (data.section === 'body' && data.row.index === lines.length) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fillColor = [230, 230, 230];
      }
    },
  });

  y = doc.lastAutoTable.finalY + 8;

  // ---- VIEILLISSEMENT (AGING) ----
  y = pdfCommon.checkPageBreak(doc, y, 30);
  const agingCols = [
    { header: 'COURANT', dataKey: 'current' },
    { header: '1-30 JOURS', dataKey: 'd1_30' },
    { header: '31-60 JOURS', dataKey: 'd31_60' },
    { header: '61-90 JOURS', dataKey: 'd61_90' },
    { header: '90+ JOURS', dataKey: 'd90_plus' },
  ];
  doc.autoTable({
    startY: y,
    columns: agingCols,
    body: [{
      current: money(aging.current),
      d1_30: money(aging.d1_30),
      d31_60: money(aging.d31_60),
      d61_90: money(aging.d61_90),
      d90_plus: money(aging.d90_plus),
    }],
    theme: 'grid',
    tableWidth: pdfCommon.CONTENT_WIDTH,
    styles: {
      fontSize: 8, halign: 'right', font: 'courier',
      cellPadding: { top: 2, right: 2, bottom: 2, left: 2 },
      lineColor: pdfCommon.COLORS.black, lineWidth: 0.2, textColor: pdfCommon.COLORS.black,
    },
    headStyles: {
      fillColor: pdfCommon.COLORS.headerBg, textColor: pdfCommon.COLORS.black,
      fontStyle: 'bold', halign: 'center', fontSize: 8, font: 'helvetica',
    },
    margin: { left: pdfCommon.PAGE.margin.left, right: pdfCommon.PAGE.margin.right },
  });

  y = doc.lastAutoTable.finalY + 8;

  // ---- TOTAUX ----
  y = pdfCommon.checkPageBreak(doc, y, 40);
  const rightX = pdfCommon.PAGE.width - pdfCommon.PAGE.margin.right;
  const labelX = rightX - 70;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(pdfCommon.FONT.body);
  doc.setTextColor(0, 0, 0);

  if (totals.credit_count > 0) {
    doc.text('Total des factures:', labelX, y);
    doc.text(money(totals.charges), rightX, y, { align: 'right' });
    y += 6;
    doc.text(`Crédits (${totals.credit_count}):`, labelX, y);
    doc.text(money(-Math.abs(totals.credits)), rightX, y, { align: 'right' });
    y += 6;
  }

  doc.text('Solde dû:', labelX, y);
  doc.text(money(totals.balance), rightX, y, { align: 'right' });
  y += 6;

  if (chargeInterest && totals.interest > 0) {
    doc.text(`Intérêts de retard (${interestRate}%/an):`, labelX, y);
    doc.text(money(totals.interest), rightX, y, { align: 'right' });
    y += 6;
  }

  doc.setLineWidth(0.5);
  doc.line(labelX, y, rightX, y);
  y += 6;

  const netDue = chargeInterest ? totals.total_with_interest : totals.balance;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  // Compte créditeur: rien à payer, c'est un crédit en faveur du client
  doc.text(netDue < -0.005 ? 'CRÉDIT À VOTRE COMPTE:' : 'TOTAL À PAYER:', labelX, y);
  doc.text(money(netDue), rightX, y, { align: 'right' });
  y += 12;

  // ---- NOTE DE PIED ----
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(pdfCommon.FONT.body);

  // Même mention d'intérêts que sur la soumission, la facture et le BL
  const interestNotice = chargeInterest ? lateInterestNotice(interestRate) : '';
  if (interestNotice) {
    y = pdfCommon.checkPageBreak(doc, y, 12);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(0, 0, 0);
    const intLine = doc.splitTextToSize(interestNotice, pdfCommon.CONTENT_WIDTH);
    doc.text(intLine, pdfCommon.PAGE.margin.left, y);
    y += intLine.length * 4 + 3;
  }

  if (settings && settings.statement_footer_note) {
    y = pdfCommon.checkPageBreak(doc, y, 12);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(0, 0, 0);
    const footerLines = doc.splitTextToSize(settings.statement_footer_note, pdfCommon.CONTENT_WIDTH);
    doc.text(footerLines, pdfCommon.PAGE.margin.left, y);
  }

  pdfCommon.drawFooter(doc);

  return doc.output('arraybuffer');
}

/**
 * Enregistre un envoi dans `statement_sends` (historique des relevés envoyés).
 * Snapshot figé: ce qui a été réclamé au client ce jour-là, même si des paiements
 * arrivent ensuite. Best-effort: ne lève jamais (l'envoi est déjà parti).
 * @param {object} statement - relevé construit par buildStatement()
 * @param {object} opts - { emails, cc, chargeInterest, pdfPath }
 * @returns {Promise<{ saved: boolean, id: number|null }>} ligne écrite (id) ou non
 */
async function recordStatementSend(statement, { emails, cc, chargeInterest, pdfPath }) {
  try {
    const t = statement.totals;
    const user = await getRequestUser().catch(() => null);
    const row = {
      client_id: statement.client.id,
      client_name: statement.client.name,
      statement_date: statement.statementDate,
      sent_at: new Date().toISOString(),
      sent_to: emails,
      cc,
      include_interest: chargeInterest,
      interest_rate: statement.interestRate,
      balance: t.balance,
      interest: t.interest,
      total_due: chargeInterest ? t.total_with_interest : t.balance,
      open_count: t.open_count,
      credit_count: t.credit_count,
      invoices: statement.invoices.map(inv => ({
        invoice_id: inv.id,
        invoice_number: inv.invoice_number,
        source_number: inv.source_number || null,
        invoice_date: inv.invoice_date,
        due_date: inv.due_date,
        balance: inv.balance,
        days_overdue: inv.days_overdue,
        interest: chargeInterest ? inv.interest : 0,
        is_credit: !!inv.is_credit,
      })),
      pdf_path: pdfPath,
      user_id: user?.id || null,
    };
    const { data, error } = await supabaseAdmin.from('statement_sends').insert(row).select('id').single();
    if (error) {
      console.error('Historique des relevés non enregistré:', error.message);
      return { saved: false, id: null };
    }
    return { saved: true, id: data?.id ?? null };
  } catch (e) {
    console.error('Historique des relevés non enregistré:', e.message);
    return { saved: false, id: null };
  }
}

/**
 * POST /api/statements/[clientId]/send-email
 * Body: { emails?: string[], print_only?: boolean, as_of?: 'YYYY-MM-DD',
 *         include_interest?: boolean, save_to_client?: boolean }
 */
export async function POST(request, { params }) {
  try {
    const { clientId } = params;
    const body = await request.json();
    const { emails: customEmails, print_only, as_of, include_interest, save_to_client } = body;
    // Intérêts facturés par défaut; false = geste commercial (aucune mention nulle part)
    const chargeInterest = include_interest !== false;

    const statement = await buildStatement(supabaseAdmin, clientId, { asOf: as_of });
    if (!statement) {
      return NextResponse.json({ success: false, error: 'Client non trouvé' }, { status: 404 });
    }

    if (statement.invoices.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: `Aucune facture impayée ni crédit pour ce client au ${formatDateFr(statement.statementDate)}`,
        },
        { status: 400 }
      );
    }

    // Déterminer les destinataires (sauf en aperçu)
    let emailAddresses = [];
    let savedEmails = [];
    let historySaved = false;
    let resendId = null;
    let emailJournal = null;
    if (!print_only) {
      if (customEmails && customEmails.length > 0) {
        emailAddresses = customEmails.filter(Boolean);
      } else {
        const c = statement.client;
        if (c.email_billing) emailAddresses.push(c.email_billing);
        else if (c.email_admin) emailAddresses.push(c.email_admin);
        else if (c.email) emailAddresses.push(c.email);
        else if (c.email_2) emailAddresses.push(c.email_2);
      }
      if (emailAddresses.length === 0) {
        return NextResponse.json(
          { success: false, error: 'Aucune adresse email disponible. Utilisez "Aperçu" pour générer le PDF sans envoi.' },
          { status: 400 }
        );
      }
    }

    statement.chargeInterest = chargeInterest;

    // Générer le PDF
    const pdfBuffer = generateStatementPDF(statement);
    const pdfBufferNode = Buffer.from(pdfBuffer);

    // Upload dans Storage (bucket invoices, préfixe statements/)
    let pdfUrl = null;
    let pdfPath = null;
    try {
      const [year, month] = statement.statementDate.split('-');
      const safeName = (statement.client.name || `client-${clientId}`).replace(/[^a-zA-Z0-9-_]/g, '_').substring(0, 40);
      // Suffixe distinct quand les intérêts sont retirés: évite qu'un aperçu précédent
      // (même chemin, donc même URL signée) reste affiché depuis le cache du navigateur.
      const variant = chargeInterest ? '' : '-sans-interets';
      // Envoi réel: nom horodaté (HHMMSS) → chaque envoi garde son PDF (historique);
      // aperçu: chemin stable, écrasé à chaque génération.
      const stamp = print_only ? '' : `-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}`;
      const storagePath = `statements/${year}/${month}/etat-compte-${safeName}-${statement.statementDate}${variant}${stamp}.pdf`;
      pdfPath = storagePath;

      const { error: uploadError } = await supabaseAdmin
        .storage.from('invoices')
        .upload(storagePath, pdfBufferNode, { contentType: 'application/pdf', upsert: true });

      if (uploadError) {
        console.error('Erreur upload PDF relevé:', uploadError.message);
      } else {
        const { data: urlData } = await supabaseAdmin
          .storage.from('invoices')
          .createSignedUrl(storagePath, 60 * 60 * 24 * 365 * 10);
        pdfUrl = urlData?.signedUrl || null;
      }
    } catch (storageErr) {
      console.error('Erreur Storage relevé (non bloquante):', storageErr.message);
    }

    // Envoyer le courriel (sauf aperçu)
    if (!print_only) {
      const companyName = pdfCommon.COMPANY.name;
      const fromEmail = process.env.RESEND_FROM_EMAIL || 'noreply@servicestmt.com';
      const t = statement.totals;

      const htmlContent = `
        <!DOCTYPE html>
        <html>
        <body style="font-family: Arial, sans-serif; margin: 0; padding: 20px; background-color: #f5f5f5;">
          <div style="max-width: 600px; margin: 0 auto; background: white; padding: 30px; border-radius: 8px;">
            <h2 style="color: #333; margin-bottom: 20px;">État de compte</h2>
            <p>Bonjour,</p>
            <p>Veuillez trouver ci-joint votre état de compte au <strong>${formatDateFr(statement.statementDate)}</strong>.</p>
            <p>Nombre de factures impayées: <strong>${t.open_count}</strong>${
                 t.credit_count > 0
                   ? `<br>Crédits à votre compte: <strong>${t.credit_count}</strong> (${Number(t.credits).toFixed(2)} $)`
                   : ''
               }<br>
               ${
                 t.balance < -0.005
                   ? `Crédit à votre compte: <strong>${Math.abs(Number(t.balance)).toFixed(2)} $</strong> — aucun montant n'est dû.`
                   : `Solde dû: <strong>${Number(t.balance).toFixed(2)} $</strong>${
                       chargeInterest && t.interest > 0
                         ? `<br>Intérêts de retard: <strong>${Number(t.interest).toFixed(2)} $</strong><br>Total à payer: <strong>${Number(t.total_with_interest).toFixed(2)} $</strong>`
                         : ''
                     }`
               }</p>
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
        subject: `État de compte au ${formatDateFr(statement.statementDate)} — ${statement.client.name} — ${companyName}`,
        html: htmlContent,
        attachments: [{
          filename: `Etat_de_compte_${statement.statementDate}.pdf`,
          content: pdfBufferNode,
          contentType: 'application/pdf',
        }],
      };

      if (process.env.COMPANY_EMAIL) {
        emailConfig.cc = [process.env.COMPANY_EMAIL];
      }

      const result = await resend.emails.send(emailConfig);
      if (result.error) {
        console.error('Erreur envoi email relevé:', result.error);
        return NextResponse.json(
          { success: false, error: `Erreur envoi email: ${result.error.message}` },
          { status: 500 }
        );
      }

      // Mémoriser au dossier client les adresses saisies à la volée (après envoi réussi)
      if (save_to_client !== false) {
        try {
          // Fiche payeur (peut différer de clientId si on a ouvert une fiche rattachée)
          savedEmails = await saveNewEmailsToClient(
            statement.client.id, statement.client, emailAddresses, statement.group?.emails
          );
        } catch (saveErr) {
          console.error('Enregistrement des courriels (non bloquant):', saveErr.message);
        }
      }

      // Historique: trace figée de ce qui vient d'être envoyé (jamais bloquant)
      const history = await recordStatementSend(statement, {
        emails: emailAddresses,
        cc: process.env.COMPANY_EMAIL || null,
        chargeInterest,
        pdfPath,
      });
      historySaved = history.saved;

      // Journal des envois (suivi de livraison par identifiant Resend; erreur VÉRIFIÉE)
      resendId = result.data?.id || null;
      emailJournal = await recordEmailSend(supabaseAdmin, {
        documentType: 'statement',
        documentId: history.id,
        documentNumber: `État de compte au ${statement.statementDate}`,
        clientId: statement.client.id,
        clientName: statement.client.name,
        recipients: emailAddresses,
        cc: emailConfig.cc || [],
        subject: emailConfig.subject,
        resendId,
      });
    }

    if (print_only) {
      return NextResponse.json({
        success: true,
        message: `État de compte prêt pour ${statement.client.name} (au ${formatDateFr(statement.statementDate)})${
        !chargeInterest && statement.totals.interest > 0 ? ' — sans intérêts de retard' : ''
      }`,
        pdf_url: pdfUrl,
        print_only: true,
      });
    }

    const ccNote = process.env.COMPANY_EMAIL ? ` (copie au bureau: ${process.env.COMPANY_EMAIL})` : '';
    const savedNote = savedEmails.length > 0
      ? ` — ${savedEmails.length > 1 ? 'adresses ajoutées' : 'adresse ajoutée'} au dossier client: ${savedEmails.join(', ')}`
      : '';
    const journalWarn = journalWarning(emailJournal, 'ce relevé');
    return NextResponse.json({
      success: true,
      saved_emails: savedEmails,
      history_saved: historySaved,
      warning: historySaved
        ? journalWarn
        : 'Relevé envoyé, mais l\'historique des relevés n\'a pas pu être enregistré (voir le journal serveur).',
      email_send: {
        resend_id: resendId,
        journal_saved: !!emailJournal?.ok,
        journal_warning: journalWarn,
        document_label: `État de compte au ${formatDateFr(statement.statementDate)}`,
      },
      message: `État de compte au ${formatDateFr(statement.statementDate)}${
        !chargeInterest && statement.totals.interest > 0 ? ' (sans intérêts de retard)' : ''
      } envoyé à ${emailAddresses.join(', ')}${ccNote}${savedNote}`,
      sentTo: emailAddresses,
      cc: process.env.COMPANY_EMAIL || null,
      pdf_url: pdfUrl,
    });
  } catch (error) {
    console.error('Erreur API statements send-email:', error);
    return NextResponse.json(
      { success: false, error: 'Erreur serveur', details: error.message },
      { status: 500 }
    );
  }
}
