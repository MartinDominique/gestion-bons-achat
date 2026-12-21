/**
 * @file lib/utils/agingCsv.js
 * @description Rapport « Âge des comptes clients »: export CSV (sommaire + détail).
 *              - Format Excel en français (Québec): séparateur « ; », virgule décimale, pas de
 *                symbole $ dans les cellules (les montants restent des nombres), BOM UTF-8 et
 *                fins de ligne CRLF pour que les accents s'ouvrent bien dans Excel.
 *              - Sommaire: une ligne par client payeur + TOTAUX + %.
 *              - Détail: une ligne par facture ouverte (client, n°, dates, montant, payé, solde,
 *                jours, tranche).
 *              - Module pur (CommonJS): utilisé par l'écran (téléchargement) et par le courriel
 *                de sauvegarde (pièce jointe).
 * @version 1.0.0
 * @date 2026-12-21
 * @changelog
 *   1.0.0 - Version initiale
 */

const SEP = ';';
const EOL = '\r\n';
const BOM = '\ufeff';

/** Nombre → « 1234,56 » (Excel fr-CA), vide si non numérique. */
function num(n) {
  if (n === null || n === undefined || n === '') return '';
  const v = Number(n);
  if (!Number.isFinite(v)) return '';
  return v.toFixed(2).replace('.', ',');
}

/** Texte protégé pour une cellule CSV. */
function cell(v) {
  const s = v === null || v === undefined ? '' : String(v);
  if (/[";\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function row(values) {
  return values.map(cell).join(SEP);
}

function baseLabel(report) {
  return report.basis === 'due' ? 'Échéance' : 'Date de facture';
}

/**
 * CSV du sommaire (une ligne par client payeur).
 * @param {object} report - résultat de buildAgingReport()
 * @returns {string}
 */
function summaryCsv(report) {
  const defs = report.buckets || [];
  const lines = [];
  lines.push(row(['Âge des comptes clients', `au ${report.as_of}`, `Base: ${baseLabel(report)}`]));
  lines.push(row(['Client', 'Factures', 'Montant dû', ...defs.map(b => b.label)]));
  for (const c of report.clients || []) {
    lines.push(row([c.name, c.invoice_count, num(c.balance), ...defs.map(b => num(c.buckets[b.key]))]));
  }
  const t = report.totals || { balance: 0, buckets: {}, percents: {} };
  lines.push(row(['TOTAUX', t.invoice_count ?? '', num(t.balance), ...defs.map(b => num(t.buckets[b.key]))]));
  lines.push(row(['%', '', num(100), ...defs.map(b => num(t.percents?.[b.key]))]));
  return BOM + lines.join(EOL) + EOL;
}

/**
 * CSV du détail (une ligne par facture ouverte, tous les clients ou ceux demandés).
 * @param {object} report
 * @param {object} [options]
 * @param {Array<number>} [options.clientIds] - fiches payeur à inclure (toutes si vide)
 * @returns {string}
 */
function detailCsv(report, options = {}) {
  const defs = report.buckets || [];
  const labelOf = Object.fromEntries(defs.map(b => [b.key, b.label]));
  const wanted = Array.isArray(options.clientIds) && options.clientIds.length > 0
    ? new Set(options.clientIds.map(Number))
    : null;
  const lines = [];
  lines.push(row(['Détails de l\'âge des comptes', `au ${report.as_of}`, `Base: ${baseLabel(report)}`]));
  lines.push(row(['Client', 'Fiche', 'Numéro', 'Réf.', 'Date', 'Échéance', 'Montant', 'Payé', 'Solde', 'Jours', 'Tranche']));
  for (const c of report.clients || []) {
    if (wanted && !wanted.has(Number(c.id))) continue;
    for (const inv of c.invoices || []) {
      lines.push(row([
        c.name,
        inv.client_label || '',
        inv.invoice_number,
        inv.source_number || '',
        inv.invoice_date || '',
        inv.due_date || '',
        num(inv.total),
        num(inv.paid),
        num(inv.balance),
        inv.days,
        labelOf[inv.bucket] || inv.bucket,
      ]));
    }
  }
  return BOM + lines.join(EOL) + EOL;
}

module.exports = { summaryCsv, detailCsv, num, cell };
