/**
 * @file lib/services/aging-pdf.js
 * @description Rapport « Âge des comptes clients »: constructeurs PDF (jsPDF, lettre).
 *              - Présentation inspirée du rapport Acomba « Âge des comptes de clients »:
 *                sommaire = une ligne par client payeur (Nom, Factures, Montant dû, tranches),
 *                ligne TOTAUX puis ligne des % par tranche; détail = une page par client
 *                (en-tête Services TMT, client + adresse, une ligne par facture ouverte:
 *                date, numéro, réf., échéance, montant, payé, solde, jours, tranche, puis
 *                le tableau des tranches).
 *              - Constructeurs purs (retournent un jsPDF, pas de save/output): réutilisés
 *                côté client (téléchargement) ET serveur (pièce jointe du courriel de sauvegarde).
 *              - En-tête / pied via pdf-common.js; tout le texte en noir (règle PDF).
 *              - Montants en format québécois (1 234,56 $, négatif « -40,00 $ »).
 * @version 1.1.0
 * @date 2026-12-29
 * @changelog
 *   1.1.0 - Rapport « tous les détails »: le sommaire (tous les clients, TOTAUX + %) en première page,
 *           puis une page par client (option withSummary de buildAgingDetailDoc). Le dessin du
 *           sommaire est partagé (drawSummary) pour que les deux rapports restent identiques.
 *           Le PDF sommaire seul et le PDF d'un client ne changent pas.
 *   1.0.0 - Version initiale
 */

const { jsPDF } = require('jspdf');
require('jspdf-autotable');
const pdfCommon = require('./pdf-common');
const { BASIS_LABELS } = require('../utils/agingBuckets');

const { CONTENT_WIDTH, COLORS, PAGE, FONT } = pdfCommon;

const MONTHS_FR = ['', 'janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/** « 1 234,56 $ » (fr-CA), espaces insécables remplacées pour la police Helvetica de jsPDF. */
function money(amount) {
  const n = Number(amount) || 0;
  const s = new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD' }).format(n);
  return s.replace(/[\u00a0\u202f]/g, ' ');
}

/** « 55,87 % » */
function percent(p) {
  const n = Number(p) || 0;
  return `${n.toFixed(2).replace('.', ',')} %`;
}

/** YYYY-MM-DD → « 31 août 2026 » */
function longDate(ymd) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd || '';
  const [y, m, d] = ymd.split('-');
  return `${parseInt(d, 10)} ${MONTHS_FR[parseInt(m, 10)]} ${y}`;
}

/** YYYY-MM-DD → « AA/MM/JJ » (comme Acomba, court dans les colonnes) */
function shortDate(ymd) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd || '-';
  const [y, m, d] = ymd.split('-');
  return `${y.slice(2)}/${m}/${d}`;
}

const TABLE_STYLES = {
  fontSize: 8,
  cellPadding: { top: 1.6, right: 2, bottom: 1.6, left: 2 },
  lineColor: COLORS.black,
  lineWidth: 0.2,
  textColor: COLORS.black,
  font: 'helvetica',
  overflow: 'linebreak',
  valign: 'middle',
};

const HEAD_STYLES = {
  fillColor: COLORS.headerBg,
  textColor: COLORS.black,
  fontStyle: 'bold',
  fontSize: 8,
};

function basisLabel(report) {
  return BASIS_LABELS[report.basis] || BASIS_LABELS.invoice;
}

function headerFields(report, extra = []) {
  return [
    { label: 'Au:', value: longDate(report.as_of) },
    { label: 'Base:', value: basisLabel(report), bold: false },
    ...extra,
  ];
}

// ============================================
// SOMMAIRE (tous les clients)
// ============================================

/**
 * Dessine le sommaire (une ligne par client, TOTAUX + % par tranche, légende) sur la page
 * COURANTE du document, qui doit être vierge. Partagé par le PDF sommaire et la première
 * page du PDF « tous les détails »: les deux affichent exactement la même chose.
 * @param {jsPDF} doc
 * @param {object} report - résultat de buildAgingReport()
 * @param {string|null} logoBase64
 */
function drawSummary(doc, report, logoBase64) {
  const defs = report.buckets || [];

  let y = pdfCommon.drawHeader(doc, logoBase64, {
    title: 'ÂGE DES COMPTES CLIENTS',
    fields: headerFields(report, [
      { label: 'Clients:', value: String(report.totals?.client_count ?? report.clients.length) },
      { label: 'Montant dû:', value: money(report.totals?.balance) },
    ]),
  });

  const columns = [
    { header: 'Client', dataKey: 'name' },
    { header: 'Fact.', dataKey: 'count' },
    { header: 'Montant dû', dataKey: 'balance' },
    ...defs.map(b => ({ header: b.label, dataKey: b.key })),
  ];

  const body = (report.clients || []).map(c => ({
    name: c.members && c.members.length > 1 ? `${c.name}\n(${c.members.join(', ')})` : c.name,
    count: String(c.invoice_count),
    balance: money(c.balance),
    ...Object.fromEntries(defs.map(b => [b.key, money(c.buckets?.[b.key])])),
  }));

  const t = report.totals || { balance: 0, buckets: {}, percents: {} };
  body.push({
    name: 'TOTAUX',
    count: String(t.invoice_count ?? ''),
    balance: money(t.balance),
    ...Object.fromEntries(defs.map(b => [b.key, money(t.buckets?.[b.key])])),
    _total: true,
  });
  body.push({
    name: '',
    count: '',
    balance: percent(100),
    ...Object.fromEntries(defs.map(b => [b.key, percent(t.percents?.[b.key])])),
    _pct: true,
  });

  // Largeurs: nom large, montants à droite
  const amountW = defs.length >= 5 ? 24 : 27;
  const columnStyles = { name: { cellWidth: 'auto' }, count: { cellWidth: 12, halign: 'center' }, balance: { cellWidth: amountW, halign: 'right' } };
  for (const b of defs) columnStyles[b.key] = { cellWidth: amountW, halign: 'right' };

  doc.autoTable({
    startY: y,
    columns,
    body,
    theme: 'grid',
    tableWidth: CONTENT_WIDTH,
    styles: TABLE_STYLES,
    headStyles: { ...HEAD_STYLES, halign: 'center' },
    columnStyles,
    margin: { left: PAGE.margin.left, right: PAGE.margin.right, top: PAGE.margin.top + 10 },
    didParseCell: (data) => {
      const raw = data.row.raw || {};
      if (data.section === 'body' && (raw._total || raw._pct)) {
        data.cell.styles.fontStyle = 'bold';
        if (raw._total) data.cell.styles.fillColor = COLORS.headerBg;
      }
    },
    didDrawPage: (data) => {
      if (data.pageNumber > 1) {
        doc.setFontSize(10);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(...COLORS.black);
        doc.text(`ÂGE DES COMPTES CLIENTS au ${longDate(report.as_of)} (suite)`, PAGE.margin.left, PAGE.margin.top + 5);
      }
    },
  });

  y = doc.lastAutoTable.finalY + 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(FONT.tableNotes);
  doc.setTextColor(...COLORS.black);
  const legend = report.basis === 'due'
    ? 'Tranches selon les jours de RETARD depuis l\'échéance (Courant = non échu), comme l\'état de compte.'
    : 'Tranches selon les jours depuis la DATE DE FACTURE: Courant 0-30 j, 30 jours = 31-60 j, 60 jours = 61-90 j, 90 jours = 91 j et plus.';
  doc.text(legend, PAGE.margin.left, y);
  y += 4;
  doc.text('Solde = total de la facture - paiements reçus au plus tard à la date du rapport. Les notes de crédit (négatives) réduisent le montant dû.', PAGE.margin.left, y);
}

/**
 * PDF du sommaire: une ligne par client, TOTAUX + % par tranche.
 * @param {object} report - résultat de buildAgingReport()
 * @param {string|null} logoBase64
 * @returns {jsPDF}
 */
function buildAgingSummaryDoc(report, logoBase64) {
  const doc = new jsPDF({ format: 'letter', unit: 'mm' });
  drawSummary(doc, report, logoBase64);
  pdfCommon.drawFooter(doc);
  return doc;
}

// ============================================
// DÉTAIL (une page par client)
// ============================================

/**
 * PDF du détail: une page par client (saut de page entre chaque).
 * @param {object} report
 * @param {string|null} logoBase64
 * @param {object} [options]
 * @param {Array<number>} [options.clientIds] - fiches payeur à inclure (toutes si vide)
 * @param {boolean} [options.withSummary] - true = le sommaire de TOUS les clients du rapport en
 *   première page (même présentation que le PDF sommaire), puis les pages de détail
 * @returns {jsPDF}
 */
function buildAgingDetailDoc(report, logoBase64, options = {}) {
  const defs = report.buckets || [];
  const labelOf = Object.fromEntries(defs.map(b => [b.key, b.label]));
  const wanted = Array.isArray(options.clientIds) && options.clientIds.length > 0
    ? new Set(options.clientIds.map(Number))
    : null;
  const clients = (report.clients || []).filter(c => !wanted || wanted.has(Number(c.id)));

  const doc = new jsPDF({ format: 'letter', unit: 'mm' });
  const withSummary = options.withSummary === true;

  if (withSummary) drawSummary(doc, report, logoBase64);

  if (clients.length === 0) {
    if (withSummary) {
      // Le sommaire (vide, TOTAUX à 0) suffit: rien à détailler
      pdfCommon.drawFooter(doc);
      return doc;
    }
    pdfCommon.drawHeader(doc, logoBase64, { title: 'ÂGE DES COMPTES - DÉTAIL', fields: headerFields(report) });
    doc.setFontSize(FONT.body);
    doc.text('Aucune facture ouverte à cette date.', PAGE.margin.left, PAGE.margin.top + 45);
    pdfCommon.drawFooter(doc);
    return doc;
  }

  clients.forEach((c, idx) => {
    // Nouvelle page pour chaque client; après le sommaire, le premier client commence aussi
    // sur une page neuve
    if (idx > 0 || withSummary) doc.addPage();

    let y = pdfCommon.drawHeader(doc, logoBase64, {
      title: 'ÂGE DES COMPTES - DÉTAIL',
      fields: headerFields(report, [
        { label: 'Factures:', value: String(c.invoice_count) },
        { label: 'Montant dû:', value: money(c.balance) },
      ]),
    });

    y = pdfCommon.drawTwoColumns(doc, y, {
      left: {
        title: 'CLIENT',
        lines: [
          c.name,
          c.company || null,
          c.address || null,
          c.members && c.members.length > 1 ? `Fiches: ${c.members.join(', ')}` : null,
        ].filter(Boolean),
      },
      separator: true,
    });

    const showFiche = c.members && c.members.length > 1;
    const columns = [
      { header: 'Date', dataKey: 'date' },
      { header: 'Numéro', dataKey: 'number' },
      { header: 'Réf.', dataKey: 'ref' },
      ...(showFiche ? [{ header: 'Fiche', dataKey: 'fiche' }] : []),
      { header: 'Échéance', dataKey: 'due' },
      { header: 'Montant', dataKey: 'total' },
      { header: 'Payé', dataKey: 'paid' },
      { header: 'Solde', dataKey: 'balance' },
      { header: 'Jours', dataKey: 'days' },
      { header: 'Tranche', dataKey: 'bucket' },
    ];

    const body = (c.invoices || []).map(inv => ({
      date: shortDate(inv.invoice_date),
      number: inv.is_credit ? `${inv.invoice_number || ''} CR` : String(inv.invoice_number || ''),
      ref: inv.source_number || '',
      fiche: inv.client_label || '',
      due: inv.is_credit ? '-' : shortDate(inv.due_date),
      total: money(inv.total),
      paid: money(inv.paid),
      balance: money(inv.balance),
      days: String(inv.days),
      bucket: labelOf[inv.bucket] || inv.bucket,
    }));

    const sumTotal = (c.invoices || []).reduce((s, i) => s + (Number(i.total) || 0), 0);
    const sumPaid = (c.invoices || []).reduce((s, i) => s + (Number(i.paid) || 0), 0);
    body.push({
      date: '', number: 'TOTAUX', ref: '', fiche: '', due: '',
      total: money(sumTotal), paid: money(sumPaid), balance: money(c.balance), days: '', bucket: '',
      _total: true,
    });

    doc.autoTable({
      startY: y,
      columns,
      body,
      theme: 'grid',
      tableWidth: CONTENT_WIDTH,
      styles: TABLE_STYLES,
      headStyles: { ...HEAD_STYLES, halign: 'center' },
      // Largeurs fixes (mm) sur 185,9 mm utiles; la colonne « Réf. » (ou « Fiche » pour
      // un regroupement) absorbe le reste
      columnStyles: showFiche
        ? {
          date: { cellWidth: 16 }, number: { cellWidth: 16 }, ref: { cellWidth: 21 }, fiche: { cellWidth: 'auto' },
          due: { cellWidth: 16 }, total: { cellWidth: 22, halign: 'right' }, paid: { cellWidth: 20, halign: 'right' },
          balance: { cellWidth: 22, halign: 'right' }, days: { cellWidth: 11, halign: 'center' }, bucket: { cellWidth: 20 },
        }
        : {
          date: { cellWidth: 17 }, number: { cellWidth: 17 }, ref: { cellWidth: 'auto' },
          due: { cellWidth: 17 }, total: { cellWidth: 24, halign: 'right' }, paid: { cellWidth: 22, halign: 'right' },
          balance: { cellWidth: 24, halign: 'right' }, days: { cellWidth: 12, halign: 'center' }, bucket: { cellWidth: 22 },
        },
      margin: { left: PAGE.margin.left, right: PAGE.margin.right, top: PAGE.margin.top + 10 },
      didParseCell: (data) => {
        if (data.section === 'body' && data.row.raw?._total) {
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.fillColor = COLORS.headerBg;
        }
      },
      didDrawPage: (data) => {
        if (data.pageNumber > 1 && data.pageCount > 1) {
          doc.setFontSize(10);
          doc.setFont('helvetica', 'bold');
          doc.setTextColor(...COLORS.black);
          doc.text(`${c.name} - âge des comptes au ${longDate(report.as_of)} (suite)`, PAGE.margin.left, PAGE.margin.top + 5);
        }
      },
    });

    y = doc.lastAutoTable.finalY + 8;

    // Tableau des tranches du client
    y = pdfCommon.checkPageBreak(doc, y, 30);
    doc.autoTable({
      startY: y,
      columns: defs.map(b => ({ header: b.label, dataKey: b.key })),
      body: [Object.fromEntries(defs.map(b => [b.key, money(c.buckets?.[b.key])]))],
      theme: 'grid',
      tableWidth: CONTENT_WIDTH,
      styles: { ...TABLE_STYLES, halign: 'right', fontStyle: 'bold' },
      headStyles: { ...HEAD_STYLES, halign: 'center' },
      margin: { left: PAGE.margin.left, right: PAGE.margin.right },
    });
  });

  pdfCommon.drawFooter(doc);
  return doc;
}

module.exports = {
  buildAgingSummaryDoc,
  buildAgingDetailDoc,
  money,
  percent,
  longDate,
};
