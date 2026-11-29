/**
 * @file lib/catalog/classify.test.js
 * @description Tests du classement automatique (catégorie + marque) et cohérence des règles.
 * @version 1.0.0
 * @date 2026-11-28
 * @changelog
 *   1.0.0 - Version initiale
 */
import { describe, it, expect } from 'vitest';
import { classifyProduct, suggestCategory, suggestManufacturer, normalizeText } from './classify.js';
import { CATEGORY_SLUGS, flattenTaxonomy, UNCLASSIFIED } from './taxonomy.js';
import { KEYWORD_RULES, GROUP_DEFAULTS, BRAND_KEYWORDS, BRAND_PREFIXES } from './rules.js';

describe('règles', () => {
  it('ne visent que des catégories qui existent', () => {
    const used = [...KEYWORD_RULES.map(([c]) => c), ...Object.values(GROUP_DEFAULTS)];
    expect(used.filter((c) => !CATEGORY_SLUGS.has(c))).toEqual([]);
  });
  it('n\'utilisent que la syntaxe commune à JavaScript et PostgreSQL', () => {
    const all = [...KEYWORD_RULES, ...BRAND_KEYWORDS, ...BRAND_PREFIXES].map(([, p]) => p);
    all.forEach((p) => {
      expect(() => new RegExp(p)).not.toThrow();
      expect(p).not.toMatch(/\(\?[=!<]/); // pas de lookahead / lookbehind
    });
  });
  it('donnent des slugs uniques', () => {
    const slugs = flattenTaxonomy().map((r) => r.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });
});

describe('catégorie', () => {
  it('retire les accents et met en majuscules', () => {
    expect(normalizeText('Démarreur à boîtier')).toBe('DEMARREUR A BOITIER');
  });
  it('mot-clé et ancien groupe d\'accord → confiance haute', () => {
    expect(suggestCategory({ description: 'FUSIBLE 5X20MM 10A', legacyGroup: '160' }))
      .toMatchObject({ category: 'protection/fusibles', confidence: 'high' });
  });
  it('ancien groupe fourre-tout: le mot-clé décide', () => {
    expect(suggestCategory({ description: 'CONTACTEUR 9A 1NO 120V', legacyGroup: '100' }))
      .toMatchObject({ category: 'controle-moteur/contacteurs', confidence: 'medium' });
  });
  it('composantes électroniques (groupe fourre-tout 140)', () => {
    expect(suggestCategory({ description: 'DIODE 40A 1200V RMS', legacyGroup: '140' }).category).toBe('electronique/semi-conducteurs');
    expect(suggestCategory({ description: 'WIREWOUND RESISTOR 20 Ohms 50W 1%', legacyGroup: '140' }).category).toBe('electronique/passives');
    expect(suggestCategory({ description: 'RHÉOSTAT 50W 2.5Kohms OHMITE', legacyGroup: '140' }).category).toBe('electronique/passives');
  });
  it('l\'électronique passe en dernier: relais avec diode, résistance de freinage, condensateur de moteur', () => {
    expect(suggestCategory({ description: 'RELAIS 24VDC 60A 5PIN DIODE', legacyGroup: '100' }).category).toBe('automatisation/relais');
    expect(suggestCategory({ description: 'RESISTANCE DE FREINAGE 60OHMS 100W', legacyGroup: '100' }).category).toBe('entrainements/freinage');
    expect(suggestCategory({ description: 'CONDENSATEUR 30mF', legacyGroup: '100' }).category).toBe('moteurs-mecanique/condensateurs');
  });
  it('ancien groupe fourre-tout sans mot-clé → à classer', () => {
    expect(suggestCategory({ description: 'TIGE REARMEMENT 315MM', legacyGroup: '100' }))
      .toMatchObject({ category: UNCLASSIFIED, confidence: 'none' });
  });
  it('mot-clé et ancien groupe en désaccord → confiance basse, les deux pistes données', () => {
    expect(suggestCategory({ description: 'RELAIS PHOENIX 1 P 1 DIR 120VAC', legacyGroup: '168' }))
      .toMatchObject({ category: 'automatisation/relais', confidence: 'low', alternative: 'cablage-panneau/borniers' });
    // « INDUCTIF » seul ne fait plus un capteur de proximité
    expect(suggestCategory({ description: 'BALLAST 150W HPS INDUCTIF', legacyGroup: '230' }))
      .toMatchObject({ category: 'eclairage/ballasts', confidence: 'high' });
  });
  it('porte-fusible avant fusible', () => {
    expect(suggestCategory({ description: 'PORTE FUSIBLE 3P 30A CLASSE CC' }).category).toBe('protection/porte-fusibles');
  });
  it('frais de déplacement', () => {
    expect(suggestCategory({ description: 'FRAIS DE DEPLACEMENT ST-RENE', legacyGroup: '400' }).category).toBe('services/deplacement');
  });
});

describe('marque', () => {
  it('nommée dans la description', () => {
    expect(suggestManufacturer({ code: '8018102', description: 'BOITIER RITTAL 24 X 20 X 8' }))
      .toMatchObject({ manufacturer: 'Rittal', confidence: 'high' });
  });
  it('par préfixe du code', () => {
    expect(suggestManufacturer({ code: 'CA7-9-10-120', description: 'CONTACTEUR 9A' }).manufacturer).toBe('Sprecher+Schuh');
    expect(suggestManufacturer({ code: 'P1-04ADL-1', description: 'ANALOG INPUT MODULE' }).manufacturer).toBe('AutomationDirect');
  });
  it('code à 7 chiffres sans marque dans le texte: on ne tranche pas (Rittal ou Phoenix Contact)', () => {
    expect(suggestManufacturer({ code: '2103523', description: 'BASE DE MONTAGE' }))
      .toMatchObject({ manufacturer: null, source: 'ambiguous-code' });
  });
  it('classifyProduct réunit les deux', () => {
    const r = classifyProduct({ product_id: 'L7PA004U-AD', description: 'LS SERVO DRIVE 400W', product_group: '145' });
    expect(r.category).toBe('entrainements/servos');
    expect(r.brand.manufacturer).toBe('LS Electric');
  });
});
