import { describe, expect, it } from 'vitest';
import { calcCart, effectiveCost, purchaseTotals, type BatchLike, type MedicineLike, type SettingsLike } from '../src/utils/pharmacy.js';

const settings: SettingsLike = {
  tax: { inclusivePricing: true, defaultGstRate: 12 },
  inventory: { blockSaleWithinDays: 7, allowLooseTablets: true },
};

const futureDate = (days: number) => {
  const d = new Date(Date.now() + days * 86_400_000);
  return d.toISOString().slice(0, 10);
};

const med: MedicineLike = {
  id: 'm1',
  name: 'Dolo 650',
  form: 'Tablet',
  hsn: '3004',
  mrp: 30,
  gstRate: 12,
  unitsPerStrip: 15,
  stripsPerBox: 10,
  schedule: 'OTC',
};

describe('Pharmacy business rules', () => {
  it('allocates batches in FEFO order (earliest expiry first)', () => {
    const batches: BatchLike[] = [
      {
        id: 'b-late',
        medicineId: 'm1',
        batchNo: 'B2',
        expiryDate: futureDate(180),
        purchasePrice: 20,
        mrp: 30,
        sellingPrice: 30,
        quantity: 30,
        status: 'active',
        receivedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'b-early',
        medicineId: 'm1',
        batchNo: 'B1',
        expiryDate: futureDate(60),
        purchasePrice: 18,
        mrp: 30,
        sellingPrice: 30,
        quantity: 15,
        status: 'active',
        receivedAt: '2026-01-02T00:00:00.000Z',
      },
    ];

    const res = calcCart(
      {
        id: 'cart-1',
        lines: [{ key: 'l1', medicineId: 'm1', unit: 'strip', qty: 2, batchId: null, discountPct: 0 }],
        customerName: 'Walk-in',
        billDiscountType: 'pct',
        billDiscountValue: 0,
      },
      [med],
      batches,
      settings,
    );

    expect(res.hasErrors).toBe(false);
    expect(res.total).toBe(60);
    expect(res.lines[0].allocations.map((a) => a.batchId)).toEqual(['b-early', 'b-late']);
    expect(res.lines[0].allocations[0].baseQty).toBe(15);
    expect(res.lines[0].allocations[1].baseQty).toBe(15);
  });

  it('blocks batches expiring within blockSaleWithinDays', () => {
    const batches: BatchLike[] = [
      {
        id: 'b-expiring',
        medicineId: 'm1',
        batchNo: 'B-SOON',
        expiryDate: futureDate(3),
        purchasePrice: 20,
        mrp: 30,
        sellingPrice: 30,
        quantity: 15,
        status: 'active',
        receivedAt: '2026-01-01T00:00:00.000Z',
      },
    ];

    const res = calcCart(
      {
        id: 'cart-2',
        lines: [{ key: 'l1', medicineId: 'm1', unit: 'strip', qty: 1, batchId: null, discountPct: 0 }],
        customerName: 'Walk-in',
        billDiscountType: 'pct',
        billDiscountValue: 0,
      },
      [med],
      batches,
      settings,
    );

    expect(res.hasErrors).toBe(true);
    expect(res.lines[0].error).toContain('Only 0 available');
  });

  it('computes purchase totals and effective cost across free goods', () => {
    const item = {
      medicineId: 'm1',
      batchNo: 'B1',
      mfgDate: '2026-01-01',
      expiryDate: futureDate(365),
      qty: 10,
      freeQty: 2,
      purchasePrice: 24,
      mrp: 30,
      sellingPrice: 30,
      gstRate: 12,
      discountPct: 0,
    };
    const totals = purchaseTotals([item]);
    expect(totals.subtotal).toBe(240);
    expect(totals.taxTotal).toBe(28.8);
    expect(totals.total).toBe(269);
    expect(effectiveCost(item)).toBe(20);
  });
});
