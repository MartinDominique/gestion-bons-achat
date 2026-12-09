/**
 * @file lib/utils/onOrder.test.js
 * @description Tests de la règle « En commande » (commandé − reçu par AF actif).
 * @version 1.0.0
 * @date 2026-12-09
 * @changelog
 *   1.0.0 - Version initiale
 */
import { describe, it, expect } from 'vitest';
import { buildOnOrderMap, listOnOrderLines, loadOnOrderMap } from './onOrder';

// Reproduction du bug: ACH-2610-012 (Deschênes), 6 lignes, 5 reçues, CA8P22 en attente.
const ACH_2610_012 = {
  id: 12,
  purchase_number: 'ACH-2610-012',
  status: 'partial',
  items: [
    { product_id: 'CRC7280M', quantity: 8 },
    { product_id: 'CRV8-55', quantity: 6 },
    { product_id: 'CA8P22', quantity: 2 },
    { product_id: 'CS8C22Z24D', quantity: 1 },
    { product_id: 'CA812C1024D', quantity: 6 },
    { product_id: 'CA8-P11', quantity: 10 },
  ],
};
const RECEIPT_2610_012 = {
  supplier_purchase_id: 12,
  items_received: [
    { product_id: 'CRC7280M', quantity_received: 8 },
    { product_id: 'CRV8-55', quantity_received: 6 },
    { product_id: 'CS8C22Z24D', quantity_received: 1 },
    { product_id: 'CA812C1024D', quantity_received: 6 },
    { product_id: 'CA8-P11', quantity_received: 10 },
  ],
};

describe('En commande = commandé − reçu, par AF actif', () => {
  it('une ligne entièrement reçue ne compte plus, même si l\'AF reste ouvert', () => {
    const map = buildOnOrderMap([ACH_2610_012], [RECEIPT_2610_012]);
    expect(map.get('CA812C1024D')).toBeUndefined();
    expect(map.get('CRC7280M')).toBeUndefined();
    expect(map.get('CA8P22')).toBe(2);
    expect([...map.keys()]).toEqual(['CA8P22']);
  });

  it('sans réception, toute la quantité commandée est en commande', () => {
    const map = buildOnOrderMap([{ ...ACH_2610_012, status: 'ordered' }], []);
    expect(map.get('CA812C1024D')).toBe(6);
    expect(map.get('CA8-P11')).toBe(10);
  });

  it('une réception partielle d\'une ligne laisse le reste en commande', () => {
    const receipts = [{ supplier_purchase_id: 12, items_received: [{ product_id: 'CA8-P11', quantity_received: 4 }] }];
    expect(buildOnOrderMap([ACH_2610_012], receipts).get('CA8-P11')).toBe(6);
  });

  it('seuls in_order / ordered / partial comptent', () => {
    const purchases = ['draft', 'received', 'cancelled', 'in_order', 'ordered', 'partial'].map((status, i) => ({
      id: i,
      status,
      items: [{ product_id: 'X', quantity: 1 }],
    }));
    expect(buildOnOrderMap(purchases, []).get('X')).toBe(3);
  });

  it('additionne le reste de plusieurs AF, et ne descend jamais sous zéro', () => {
    const purchases = [
      { id: 1, status: 'ordered', items: [{ product_id: 'X', quantity: 5 }] },
      { id: 2, status: 'partial', items: [{ product_id: 'X', quantity: 3 }] },
    ];
    const receipts = [
      { supplier_purchase_id: 2, items_received: [{ product_id: 'X', quantity_received: 7 }] }, // sur-réception
    ];
    expect(buildOnOrderMap(purchases, receipts).get('X')).toBe(5);
  });

  it('les réceptions sont rattachées à LEUR AF (pas à un autre AF du même produit)', () => {
    const purchases = [
      { id: 1, status: 'ordered', items: [{ product_id: 'X', quantity: 5 }] },
      { id: 2, status: 'ordered', items: [{ product_id: 'X', quantity: 3 }] },
    ];
    const receipts = [{ supplier_purchase_id: '1', items_received: [{ product_id: 'X', quantity_received: 5 }] }];
    expect(buildOnOrderMap(purchases, receipts).get('X')).toBe(3);
  });

  it('clé produit: product_id, sinon product_code / code, espaces ignorés', () => {
    const purchases = [
      { id: 1, status: 'ordered', items: [{ product_code: ' ABC ', quantity: 2 }, { code: 'DEF', quantity: '1.5' }, { quantity: 9 }] },
    ];
    const map = buildOnOrderMap(purchases, []);
    expect(map.get('ABC')).toBe(2);
    expect(map.get('DEF')).toBe(1.5);
    expect(map.size).toBe(2);
  });

  it('un produit en double sur un AF: le reçu est consommé ligne par ligne', () => {
    const purchases = [{ id: 1, status: 'partial', items: [{ product_id: 'X', quantity: 2 }, { product_id: 'X', quantity: 3 }] }];
    const receipts = [{ supplier_purchase_id: 1, items_received: [{ product_id: 'X', quantity_received: 4 }] }];
    const lines = listOnOrderLines(purchases, receipts);
    expect(lines.map((l) => l.remaining)).toEqual([0, 1]);
    expect(buildOnOrderMap(purchases, receipts).get('X')).toBe(1);
  });

  it('loadOnOrderMap lit les AF actifs puis leurs réceptions', async () => {
    const calls = [];
    const fakeClient = {
      from(table) {
        calls.push(table);
        const chain = {
          select: () => chain,
          in: async (col, values) => {
            if (table === 'supplier_purchases') {
              expect(col).toBe('status');
              expect(values).toEqual(['in_order', 'ordered', 'partial']);
              return { data: [ACH_2610_012], error: null };
            }
            expect(col).toBe('supplier_purchase_id');
            expect(values).toEqual([12]);
            return { data: [RECEIPT_2610_012], error: null };
          },
        };
        return chain;
      },
    };
    const map = await loadOnOrderMap(fakeClient);
    expect(calls).toEqual(['supplier_purchases', 'supplier_purchase_receipts']);
    expect([...map.entries()]).toEqual([['CA8P22', 2]]);
  });
});
