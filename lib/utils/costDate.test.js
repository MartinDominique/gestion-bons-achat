import { describe, it, expect } from 'vitest';
import { formatCostDate, formatCostDateLong, costTrend, costTrendTitle } from './costDate.js';

describe('formatCostDate', () => {
  it('formate en AA/MM dans le fuseau du Québec', () => {
    expect(formatCostDate('2026-12-17T15:30:00Z')).toBe('26/12');
    expect(formatCostDate('2026-01-05T12:00:00Z')).toBe('26/01');
  });
  it('tient compte du fuseau: minuit UTC le 1er = la veille au Québec', () => {
    // 2026-12-01T02:00Z = 30 nov. 21 h à Montréal
    expect(formatCostDate('2026-12-01T02:00:00Z')).toBe('26/11');
  });
  it('retourne null si vide ou invalide', () => {
    expect(formatCostDate(null)).toBeNull();
    expect(formatCostDate(undefined)).toBeNull();
    expect(formatCostDate('')).toBeNull();
    expect(formatCostDate('pas une date')).toBeNull();
  });
  it('date longue pour l\'infobulle', () => {
    expect(formatCostDateLong('2026-11-26T15:00:00Z')).toMatch(/26 nov\.? 2026/);
    expect(formatCostDateLong(null)).toBeNull();
  });
});

describe('costTrend', () => {
  it('monte / descend selon le coûtant précédent', () => {
    expect(costTrend(12.26, 11.8)).toBe('up');
    expect(costTrend(10, 11.8)).toBe('down');
    expect(costTrend('12.26', '11.80')).toBe('up');
  });
  it('rien si égal, sans historique ou invalide', () => {
    expect(costTrend(12.26, 12.26)).toBeNull();
    expect(costTrend(12.26, 12.261)).toBeNull();
    expect(costTrend(12.26, null)).toBeNull();
    expect(costTrend(null, 11.8)).toBeNull();
    expect(costTrend('abc', 11.8)).toBeNull();
    expect(costTrend(12.26, '')).toBeNull();
  });
});

describe('costTrendTitle', () => {
  it('coûtant + avant + date', () => {
    const t = costTrendTitle({ cost_price: 12.26, cost_price_1st: 11.8, cost_price_updated_at: '2026-11-26T15:00:00Z' });
    expect(t).toContain('12,26');
    expect(t).toContain('avant: 11,80');
    expect(t).toMatch(/mis à jour le 26 nov\.? 2026/);
  });
  it('sans historique ni date', () => {
    expect(costTrendTitle({ cost_price: 5 })).toContain('aucune mise à jour enregistrée');
    expect(costTrendTitle(null)).toBe('');
  });
});
