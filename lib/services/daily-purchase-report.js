/**
 * @file lib/services/daily-purchase-report.js
 * @description Gabarit HTML du rapport quotidien des achats fournisseurs (AF en cours),
 *              lisible aussi bien sur Gmail mobile (Android/iOS, mode sombre) que sur desktop.
 *              - Alerte calculée à la date du Québec (America/Toronto), jamais à l'heure UTC
 *                du serveur: 🔴 en retard / aujourd'hui, 🟠 demain.
 *              - L'alerte est TOUJOURS écrite en texte + emoji (« 🔴 Retard 13 j »), car le
 *                mode sombre de Gmail peut remplacer les couleurs de fond; la couleur reste
 *                un renfort, pas la seule information.
 *              - Mobile: cartes compactes bâties en <table> (Gmail ignore `display: flex`),
 *                3 lignes par commande, aucune étiquette répétée, police 13 px.
 *              - Desktop (≥ 601 px): tableau classique, même indicateur dans « Date prévue ».
 *              - Mobile d'abord: les cartes sont visibles par défaut et le tableau est caché
 *                en ligne; un client qui ignore les <style> affiche donc seulement les cartes.
 *              Fichier CommonJS (module.exports): utilisable par `import` (route API) et
 *              par `require` (scripts, tests).
 * @version 1.0.0
 * @date 2026-12-04
 * @changelog
 *   1.0.0 - Version initiale (extrait de app/api/send-daily-report/route.js v1.2.0 —
 *           demande Martin 2026-12-04: couleurs invisibles + police trop grande sur mobile)
 */

const TIME_ZONE = 'America/Toronto';
const DAY_MS = 24 * 60 * 60 * 1000;

const COLORS = {
  red: { bg: '#e02424', fg: '#ffffff', emoji: '🔴' },
  orange: { bg: '#f97316', fg: '#ffffff', emoji: '🟠' },
};

/** Échappe le HTML d'une valeur libre (nom de fournisseur, de client…). */
function esc(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Date du jour au Québec, en YYYY-MM-DD. */
function todayYmd(now = new Date()) {
  return now.toLocaleDateString('en-CA', { timeZone: TIME_ZONE });
}

/**
 * Ramène une date (YYYY-MM-DD, ISO ou Date) à YYYY-MM-DD au Québec.
 * Retourne null si la valeur est vide ou invalide.
 */
function toYmd(value) {
  if (!value) return null;
  if (typeof value === 'string') {
    const m = value.match(/^(\d{4}-\d{2}-\d{2})(?:$|T| )/);
    if (m && value.length === 10) return m[1]; // date pure: aucun fuseau à appliquer
  }
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-CA', { timeZone: TIME_ZONE });
}

/** Différence en jours entiers entre deux YYYY-MM-DD (b − a). */
function daysBetween(a, b) {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / DAY_MS);
}

/**
 * Alerte de livraison d'un achat.
 * @returns {{ level: 'red'|'orange', label: string, emoji: string, days: number } | null}
 *   level 'red'   → livraison aujourd'hui ou en retard
 *   level 'orange' → livraison demain
 *   null → aucune alerte (ou pas de date prévue)
 */
function getDeliveryAlert(deliveryDate, today = todayYmd()) {
  const ymd = toYmd(deliveryDate);
  if (!ymd) return null;
  const days = daysBetween(today, ymd);
  if (days < 0) {
    return { level: 'red', emoji: COLORS.red.emoji, days, label: `Retard ${-days} j` };
  }
  if (days === 0) {
    return { level: 'red', emoji: COLORS.red.emoji, days, label: "Aujourd'hui" };
  }
  if (days === 1) {
    return { level: 'orange', emoji: COLORS.orange.emoji, days, label: 'Demain' };
  }
  return null;
}

/** Style en ligne (fond + texte) d'une ligne/carte selon l'alerte. */
function alertStyle(alert) {
  if (!alert) return '';
  const c = COLORS[alert.level];
  return `background-color: ${c.bg}; color: ${c.fg}; font-weight: bold;`;
}

/** Badge texte de l'alerte (« 🔴 Retard 13 j »), vide sans alerte. */
function alertBadge(alert) {
  if (!alert) return '';
  return `${alert.emoji} ${alert.label}`;
}

function formatDate(value) {
  return toYmd(value) || 'N/A';
}

function formatAmount(amount) {
  const n = Number(amount);
  if (!n) return '0,00 $';
  return new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD' }).format(n);
}

function translateStatus(status) {
  const statusMap = {
    draft: 'Brouillon',
    in_order: 'En commande',
    ordered: 'Commandé',
  };
  return statusMap[status] || status || '';
}

/** Compte les alertes d'une liste d'achats. */
function countAlerts(purchases, today = todayYmd()) {
  const counts = { red: 0, orange: 0, total: purchases.length };
  for (const p of purchases) {
    const a = getDeliveryAlert(p.delivery_date, today);
    if (a) counts[a.level] += 1;
  }
  return counts;
}

/** Objet du courriel: les alertes d'abord (tronqué sur mobile après ~40 caractères). */
function buildSubject(purchases, today = todayYmd()) {
  const c = countAlerts(purchases, today);
  const parts = [];
  if (c.red) parts.push(`🔴 ${c.red} à livrer/en retard`);
  if (c.orange) parts.push(`🟠 ${c.orange} demain`);
  if (parts.length === 0) {
    return `📋 Rapport quotidien - ${c.total} achat(s) en cours`;
  }
  return `${parts.join(' · ')} · ${c.total} achat(s) en cours — Rapport quotidien`;
}

/* ------------------------------------------------------------------ */
/* Gabarit                                                              */
/* ------------------------------------------------------------------ */

const TD = 'padding: 8px 10px; border: 1px solid #e5e7eb; font-size: 13px; vertical-align: top;';
const TH = 'padding: 10px; border: 1px solid #e5e7eb; text-align: left; font-weight: 600; color: #374151; font-size: 12px; background-color: #f3f4f6;';

function desktopRow(p, today) {
  const alert = getDeliveryAlert(p.delivery_date, today);
  const style = alertStyle(alert);
  const badge = alert ? ` <span style="white-space: nowrap;">${alertBadge(alert)}</span>` : '';
  return `
            <tr style="${style}">
              <td style="${TD}">${esc(p.purchase_number) || 'N/A'}</td>
              <td style="${TD}">${esc(p.supplier_name) || 'N/A'}</td>
              <td style="${TD}">${esc(p.client_name) || '—'}</td>
              <td style="${TD}">${esc(p.linked_po_number) || 'N/A'}</td>
              <td style="${TD} white-space: nowrap;">${formatDate(p.created_at)}</td>
              <td style="${TD} white-space: nowrap;">${formatDate(p.delivery_date)}${badge}</td>
              <td style="${TD} white-space: nowrap; text-align: right;">${formatAmount(p.total_amount)}</td>
              <td style="${TD}">${translateStatus(p.status)}</td>
            </tr>`;
}

/**
 * Carte mobile compacte (3 lignes), bâtie en <table> pour Gmail:
 *   🔴 ACH-2610-012 · Deschênes                 923,30 $
 *   Multi-Excel · PO 4521
 *   Prévue 2026-11-21 · Retard 13 j · Commandé · créée 2026-10-16
 */
function mobileCard(p, today) {
  const alert = getDeliveryAlert(p.delivery_date, today);
  const style = alertStyle(alert);
  const secondary = alert ? 'opacity: 0.92;' : 'color: #4b5563;';
  // L'emoji est déjà devant le N° de commande: ici, le texte seul
  const badge = alert ? ` · <strong style="white-space: nowrap;">${alert.label}</strong>` : '';
  const who = [esc(p.client_name), p.linked_po_number ? `PO ${esc(p.linked_po_number)}` : ''].filter(Boolean).join(' · ');
  return `
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
               style="border-collapse: separate; border: 1px solid #e5e7eb; border-radius: 8px; margin: 0 0 8px 0; ${style}">
          <tr>
            <td style="padding: 8px 10px; font-family: Arial, sans-serif; font-size: 13px; line-height: 1.35;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="font-size: 14px; font-weight: bold; padding: 0;">${alert ? alert.emoji + ' ' : ''}${esc(p.purchase_number) || 'N/A'} <span style="font-weight: normal;">· ${esc(p.supplier_name) || 'N/A'}</span></td>
                  <td align="right" style="font-size: 14px; font-weight: bold; white-space: nowrap; padding: 0 0 0 8px;">${formatAmount(p.total_amount)}</td>
                </tr>
              </table>
              ${who ? `<div style="margin-top: 2px; ${secondary}">${who}</div>` : ''}
              <div style="margin-top: 2px; ${secondary}">Prévue <strong>${formatDate(p.delivery_date)}</strong>${badge} · ${translateStatus(p.status)} · créée ${formatDate(p.created_at)}</div>
            </td>
          </tr>
        </table>`;
}

/**
 * Construit le HTML complet du courriel.
 * @param {Array} purchases  achats en cours (supplier_purchases)
 * @param {Object} [opts]
 * @param {Date}   [opts.now]  date de référence (tests)
 */
function buildDailyReportHtml(purchases, opts = {}) {
  const now = opts.now || new Date();
  const today = todayYmd(now);
  const list = Array.isArray(purchases) ? purchases : [];
  const counts = countAlerts(list, today);

  const currentDate = now.toLocaleDateString('fr-CA', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: TIME_ZONE,
  });

  const empty = `<p style="margin: 0; padding: 16px; text-align: center; font-style: italic; color: #6b7280;">Aucun achat en cours aujourd'hui</p>`;

  const alertSummary = [
    counts.red ? `🔴 <strong>${counts.red}</strong> aujourd'hui / en retard` : '',
    counts.orange ? `🟠 <strong>${counts.orange}</strong> demain` : '',
  ].filter(Boolean).join(' &nbsp;·&nbsp; ');

  return `<!DOCTYPE html>
<html lang="fr-CA">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">
  <title>Rapport quotidien des achats fournisseurs</title>
  <style>
    /* Mobile d'abord: cartes visibles, tableau caché (en ligne). Desktop: l'inverse. */
    @media only screen and (min-width: 601px) {
      .desktop-table { display: block !important; }
      .mobile-cards { display: none !important; }
      .container { max-width: 1200px !important; }
      .pad { padding: 20px 24px !important; }
    }
  </style>
</head>
<body style="font-family: Arial, sans-serif; margin: 0; padding: 8px; background-color: #f3f4f6;">
  <div class="container" style="max-width: 1200px; margin: 0 auto; background-color: #ffffff; border-radius: 8px;">

    <!-- En-tête -->
    <div class="pad" style="padding: 14px 16px; background-color: #1f2937; color: #ffffff; border-radius: 8px 8px 0 0;">
      <div style="font-size: 18px; font-weight: bold; line-height: 1.25;">📋 Achats fournisseurs en cours</div>
      <div style="margin-top: 4px; font-size: 13px; opacity: 0.9;">${esc(currentDate)} &nbsp;·&nbsp; <strong>${counts.total}</strong> achat(s)</div>
      ${alertSummary ? `<div style="margin-top: 6px; font-size: 13px;">${alertSummary}</div>` : ''}
    </div>

    <!-- Contenu -->
    <div class="pad" style="padding: 12px;">

      <!-- Légende -->
      <p style="margin: 0 0 10px 0; font-size: 12px; color: #4b5563; line-height: 1.4;">
        <span style="white-space: nowrap;">🔴 Rouge : livraison aujourd'hui ou en retard</span>
        &nbsp;·&nbsp;
        <span style="white-space: nowrap;">🟠 Orange : livraison demain</span>
      </p>

      <!-- DESKTOP - Tableau (caché en ligne, affiché ≥ 601 px) -->
      <div class="desktop-table" style="display: none;">
        <table width="100%" cellpadding="0" cellspacing="0" border="0" style="width: 100%; border-collapse: collapse;">
          <thead>
            <tr>
              <th style="${TH}">#Commande</th>
              <th style="${TH}">Fournisseur</th>
              <th style="${TH}">Client</th>
              <th style="${TH}">PO Client</th>
              <th style="${TH}">Date création</th>
              <th style="${TH}">Date prévue</th>
              <th style="${TH} text-align: right;">Montant</th>
              <th style="${TH}">Statut</th>
            </tr>
          </thead>
          <tbody>
            ${list.length ? list.map((p) => desktopRow(p, today)).join('') : `<tr><td colspan="8" style="${TD}">${empty}</td></tr>`}
          </tbody>
        </table>
      </div>

      <!-- MOBILE - Cartes compactes (visibles par défaut, cachées ≥ 601 px) -->
      <div class="mobile-cards">
        ${list.length ? list.map((p) => mobileCard(p, today)).join('') : empty}
      </div>

      <!-- Pied de page -->
      <p style="margin: 14px 0 0 0; padding-top: 10px; border-top: 1px solid #e5e7eb; color: #6b7280; font-size: 11px; line-height: 1.4;">
        Statuts inclus : Brouillon, En commande, Commandé. Rapport automatique, chaque jour de semaine à 8 h (heure de l'Est) —
        Services TMT Inc.
      </p>

    </div>
  </div>
</body>
</html>
`;
}

module.exports = {
  TIME_ZONE,
  todayYmd,
  toYmd,
  getDeliveryAlert,
  countAlerts,
  buildSubject,
  buildDailyReportHtml,
  // exposés pour les tests
  formatAmount,
  translateStatus,
};
