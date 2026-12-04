/**
 * @file lib/services/daily-purchase-report.test.js
 * @description Tests du rapport quotidien des achats: alertes à la date du Québec,
 *              objet du courriel, HTML sans flex, couleur + texte sur les alertes.
 * @version 1.0.0
 * @date 2026-12-04
 * @changelog
 *   1.0.0 - Version initiale
 */

import { describe, it, expect } from 'vitest';
import {
  getDeliveryAlert,
  countAlerts,
  buildSubject,
  buildDailyReportHtml,
  toYmd,
  todayYmd,
} from './daily-purchase-report.js';

const TODAY = '2026-12-04';

describe('getDeliveryAlert', () => {
  it('rouge si en retard, avec le nombre de jours', () => {
    const a = getDeliveryAlert('2026-11-21', TODAY);
    expect(a.level).toBe('red');
    expect(a.days).toBe(-13);
    expect(a.label).toBe('Retard 13 j');
  });
  it("rouge si aujourd'hui", () => {
    expect(getDeliveryAlert('2026-12-04', TODAY)).toMatchObject({ level: 'red', label: "Aujourd'hui" });
  });
  it('orange si demain', () => {
    expect(getDeliveryAlert('2026-12-05', TODAY)).toMatchObject({ level: 'orange', label: 'Demain' });
  });
  it('aucune alerte dans 2 jours ou sans date', () => {
    expect(getDeliveryAlert('2026-12-06', TODAY)).toBeNull();
    expect(getDeliveryAlert(null, TODAY)).toBeNull();
    expect(getDeliveryAlert('', TODAY)).toBeNull();
  });
  it('accepte un timestamp ISO (ramené à la date du Québec)', () => {
    // 2026-12-05T03:30Z = 4 déc. 22 h 30 au Québec → aujourd'hui, pas demain
    expect(getDeliveryAlert('2026-12-05T03:30:00Z', TODAY)).toMatchObject({ level: 'red' });
  });
});

describe('dates au Québec', () => {
  it('todayYmd suit America/Toronto, pas UTC', () => {
    // 4 déc. 02 h UTC = 3 déc. 21 h au Québec
    expect(todayYmd(new Date('2026-12-04T02:00:00Z'))).toBe('2026-12-03');
  });
  it('toYmd laisse une date pure intacte', () => {
    expect(toYmd('2026-12-04')).toBe('2026-12-04');
  });
});

describe('buildSubject', () => {
  const purchases = [
    { delivery_date: '2026-11-21' },
    { delivery_date: '2026-12-04' },
    { delivery_date: '2026-12-05' },
    { delivery_date: '2026-12-20' },
  ];
  it('met les alertes en premier', () => {
    expect(countAlerts(purchases, TODAY)).toEqual({ red: 2, orange: 1, total: 4 });
    expect(buildSubject(purchases, TODAY)).toBe('🔴 2 à livrer/en retard · 🟠 1 demain · 4 achat(s) en cours — Rapport quotidien');
  });
  it("garde l'ancien objet sans alerte", () => {
    expect(buildSubject([{ delivery_date: '2026-12-20' }], TODAY)).toBe('📋 Rapport quotidien - 1 achat(s) en cours');
  });
});

describe('buildDailyReportHtml', () => {
  const now = new Date('2026-12-04T13:00:00Z'); // 8 h au Québec
  const purchases = [
    {
      purchase_number: 'ACH-2610-012', supplier_name: 'Deschênes', client_name: 'Multi-Excel',
      linked_po_number: null, created_at: '2026-10-16T14:00:00Z', delivery_date: '2026-11-21',
      total_amount: 923.3, status: 'ordered',
    },
    {
      purchase_number: 'ACH-2612-001', supplier_name: 'Guillevin <Québec>', client_name: 'A & B',
      linked_po_number: 'PO-4521', created_at: '2026-12-01T14:00:00Z', delivery_date: '2026-12-05',
      total_amount: 1200, status: 'draft',
    },
    {
      purchase_number: 'ACH-2612-002', supplier_name: 'Lumen', client_name: null,
      linked_po_number: null, created_at: '2026-12-02T14:00:00Z', delivery_date: '2026-12-20',
      total_amount: 0, status: 'in_order',
    },
  ];
  const html = buildDailyReportHtml(purchases, { now });

  it("n'utilise jamais flex (non supporté par Gmail)", () => {
    expect(html).not.toMatch(/display:\s*flex/);
  });
  it("écrit l'alerte en texte + emoji, pas seulement en couleur", () => {
    expect(html).toContain('🔴 Retard 13 j');
    expect(html).toContain('🟠 Demain');
    expect(html).toContain('background-color: #e02424');
    expect(html).toContain('background-color: #f97316');
  });
  it('ne contient plus la règle qui écrasait la couleur des cartes', () => {
    expect(html).not.toMatch(/background:\s*white\s*!important/);
  });
  it("échappe le HTML des noms", () => {
    expect(html).toContain('Guillevin &lt;Québec&gt;');
    expect(html).toContain('A &amp; B');
    expect(html).not.toContain('<Québec>');
  });
  it('résumé des alertes en en-tête + PO et statut traduit', () => {
    expect(html).toContain("<strong>1</strong> aujourd'hui / en retard");
    expect(html).toContain('<strong>1</strong> demain');
    expect(html).toContain('PO PO-4521');
    expect(html).toContain('En commande');
    expect(html).toContain('923,30');
  });
  it('liste vide: message explicite', () => {
    expect(buildDailyReportHtml([], { now })).toContain("Aucun achat en cours aujourd'hui");
  });
});
