/**
 * Core pharmacy business rules — pure functions, shared by POS, store, seed and reports.
 * Keep these framework-free so they can move to the backend unchanged.
 */
import type {
  Batch,
  CartLine,
  CartState,
  Medicine,
  PurchaseItem,
  SaleAllocation,
  SaleUnit,
  Settings,
} from '@/types';
import { round2 } from './format';
import { daysUntil } from './date';

export const RX_SCHEDULES = ['H', 'H1', 'X'] as const;
export const requiresRx = (m: Pick<Medicine, 'schedule'>) => m.schedule !== 'OTC';

/* ---------------- Units ---------------- */

export const unitFactor = (m: Medicine, unit: SaleUnit) =>
  unit === 'tablet' ? 1 : unit === 'strip' ? m.unitsPerStrip : m.unitsPerStrip * m.stripsPerBox;

export const baseUnitName = (m: Medicine) =>
  m.unitsPerStrip > 1 ? (m.form === 'Capsule' ? 'cap' : 'tab') : m.form === 'Syrup' || m.form === 'Drops' ? 'btl' : 'pc';

export const unitLabel = (m: Medicine, unit: SaleUnit) => {
  if (unit === 'box') return 'Box';
  if (unit === 'strip') return m.unitsPerStrip > 1 ? 'Strip' : 'Unit';
  return m.form === 'Capsule' ? 'Capsule' : 'Tablet';
};

export function allowedUnits(m: Medicine, s: Settings): SaleUnit[] {
  const u: SaleUnit[] = [];
  if (m.unitsPerStrip > 1 && s.inventory.allowLooseTablets) u.push('tablet');
  u.push('strip');
  if (m.stripsPerBox > 1) u.push('box');
  return u;
}

/** Human readable stock e.g. "4 strips + 3 tab" */
export function formatQty(m: Medicine | undefined, base: number) {
  if (!m) return String(base);
  if (m.unitsPerStrip <= 1) return `${base} ${base === 1 ? 'unit' : 'units'}`;
  const strips = Math.floor(base / m.unitsPerStrip);
  const loose = base % m.unitsPerStrip;
  const parts = [];
  if (strips) parts.push(`${strips} strip${strips === 1 ? '' : 's'}`);
  if (loose) parts.push(`${loose} ${baseUnitName(m)}`);
  return parts.join(' + ') || '0';
}

/* ---------------- Expiry ---------------- */

export type ExpiryBand = 'expired' | 'd30' | 'd60' | 'd90' | 'ok';
export function expiryBand(expiry: string): ExpiryBand {
  const d = daysUntil(expiry);
  if (d < 0) return 'expired';
  if (d <= 30) return 'd30';
  if (d <= 60) return 'd60';
  if (d <= 90) return 'd90';
  return 'ok';
}

export const isExpired = (b: Pick<Batch, 'expiryDate'>) => daysUntil(b.expiryDate) < 0;

export function batchSellable(b: Batch, s: Settings) {
  return b.status === 'active' && b.quantity > 0 && daysUntil(b.expiryDate) >= Math.max(0, s.inventory.blockSaleWithinDays);
}

export function batchBlockReason(b: Batch, s: Settings): string | null {
  if (b.status !== 'active') return `Batch is ${b.status.replace('_', ' ')}`;
  if (b.quantity <= 0) return 'Out of stock';
  const d = daysUntil(b.expiryDate);
  if (d < 0) return 'Expired';
  if (d < s.inventory.blockSaleWithinDays) return `Expires in ${d} day${d === 1 ? '' : 's'} — blocked`;
  return null;
}

/** FEFO: first-expiry-first-out, ties broken by received date */
export const fefoSort = (a: Batch, b: Batch) =>
  a.expiryDate.localeCompare(b.expiryDate) || a.receivedAt.localeCompare(b.receivedAt);

export function sellableBatches(medicineId: string, batches: Batch[], s: Settings) {
  return batches.filter((b) => b.medicineId === medicineId && batchSellable(b, s)).sort(fefoSort);
}

export function stockOf(medicineId: string, batches: Batch[], s?: Settings) {
  return batches
    .filter((b) => b.medicineId === medicineId && b.status === 'active' && (!s || batchSellable(b, s)))
    .reduce((a, b) => a + b.quantity, 0);
}

/* ---------------- Allocation ---------------- */

export function allocate(
  m: Medicine,
  batches: Batch[],
  baseQty: number,
  s: Settings,
  pinnedBatchId: string | null,
  reserved: Map<string, number>,
) {
  const candidates = pinnedBatchId
    ? batches.filter((b) => b.id === pinnedBatchId && batchSellable(b, s))
    : sellableBatches(m.id, batches, s);
  const allocations: SaleAllocation[] = [];
  let remaining = baseQty;
  for (const b of candidates) {
    if (remaining <= 0) break;
    const available = b.quantity - (reserved.get(b.id) ?? 0);
    if (available <= 0) continue;
    const take = Math.min(available, remaining);
    allocations.push({
      batchId: b.id,
      batchNo: b.batchNo,
      expiryDate: b.expiryDate,
      baseQty: take,
      unitPrice: b.sellingPrice / m.unitsPerStrip,
      unitCost: b.purchasePrice / m.unitsPerStrip,
    });
    remaining -= take;
  }
  return { allocations, shortBy: remaining };
}

/* ---------------- Cart totals ---------------- */

export interface ComputedLine {
  line: CartLine;
  medicine?: Medicine;
  baseQty: number;
  allocations: SaleAllocation[];
  unitPrice: number;
  gross: number;
  discount: number;
  billShare: number;
  taxable: number;
  tax: number;
  net: number;
  cost: number;
  error?: string;
}

export interface CartTotals {
  lines: ComputedLine[];
  gross: number;
  itemDiscount: number;
  billDiscount: number;
  taxable: number;
  tax: number;
  cgst: number;
  sgst: number;
  subtotal: number;
  roundOff: number;
  total: number;
  itemsCount: number;
  rxRequired: boolean;
  hasErrors: boolean;
}

export function calcCart(cart: CartState, medicines: Medicine[], batches: Batch[], s: Settings): CartTotals {
  const reserved = new Map<string, number>();
  const medMap = new Map(medicines.map((m) => [m.id, m]));
  const lines: ComputedLine[] = cart.lines.map((line) => {
    const m = medMap.get(line.medicineId);
    const empty: ComputedLine = { line, medicine: m, baseQty: 0, allocations: [], unitPrice: 0, gross: 0, discount: 0, billShare: 0, taxable: 0, tax: 0, net: 0, cost: 0 };
    if (!m) return { ...empty, error: 'Medicine not found' };
    if (!Number.isInteger(line.qty) || line.qty <= 0) return { ...empty, error: 'Enter a valid quantity' };
    if (!allowedUnits(m, s).includes(line.unit)) return { ...empty, error: `${unitLabel(m, line.unit)} sale not allowed` };
    const baseQty = line.qty * unitFactor(m, line.unit);
    if (line.batchId) {
      const b = batches.find((x) => x.id === line.batchId);
      const reason = b ? batchBlockReason(b, s) : 'Batch not found';
      if (reason) return { ...empty, baseQty, error: reason };
    }
    const { allocations, shortBy } = allocate(m, batches, baseQty, s, line.batchId, reserved);
    allocations.forEach((a) => reserved.set(a.batchId, (reserved.get(a.batchId) ?? 0) + a.baseQty));
    const gross = round2(allocations.reduce((a, x) => a + x.baseQty * x.unitPrice, 0));
    const discount = round2((gross * Math.min(100, Math.max(0, line.discountPct))) / 100);
    const cost = round2(allocations.reduce((a, x) => a + x.baseQty * x.unitCost, 0));
    const unitPrice = allocations[0] ? allocations[0].unitPrice * unitFactor(m, line.unit) : (m.mrp / m.unitsPerStrip) * unitFactor(m, line.unit);
    const error = shortBy > 0 ? `Only ${formatQty(m, baseQty - shortBy)} available` : undefined;
    return { ...empty, baseQty, allocations, gross, discount, cost, unitPrice: round2(unitPrice), error };
  });

  const afterLine = lines.map((l) => l.gross - l.discount);
  const sumAfter = round2(afterLine.reduce((a, b) => a + b, 0));
  const rawBill =
    cart.billDiscountType === 'pct'
      ? (sumAfter * Math.min(100, Math.max(0, cart.billDiscountValue || 0))) / 100
      : Math.max(0, cart.billDiscountValue || 0);
  const billDiscount = round2(Math.min(rawBill, sumAfter));

  // distribute bill discount proportionally; last line absorbs the rounding remainder
  let distributed = 0;
  const lastIdx = afterLine.map((v, i) => (v > 0 ? i : -1)).filter((i) => i >= 0).pop() ?? -1;
  lines.forEach((l, i) => {
    const share = i === lastIdx ? round2(billDiscount - distributed) : sumAfter ? round2((billDiscount * afterLine[i]) / sumAfter) : 0;
    distributed = round2(distributed + share);
    l.billShare = share;
    const value = round2(afterLine[i] - share);
    const rate = (l.medicine?.gstRate ?? 0) / 100;
    if (s.tax.inclusivePricing) {
      l.taxable = round2(value / (1 + rate));
      l.tax = round2(value - l.taxable);
      l.net = value;
    } else {
      l.taxable = value;
      l.tax = round2(value * rate);
      l.net = round2(value + l.tax);
    }
  });

  const sum = (f: (l: ComputedLine) => number) => round2(lines.reduce((a, l) => a + f(l), 0));
  const taxable = sum((l) => l.taxable);
  const tax = sum((l) => l.tax);
  const cgst = round2(lines.reduce((a, l) => a + round2(l.tax / 2), 0));
  const subtotal = sum((l) => l.net);
  const total = Math.round(subtotal);
  return {
    lines,
    gross: sum((l) => l.gross),
    itemDiscount: sum((l) => l.discount),
    billDiscount,
    taxable,
    tax,
    cgst,
    sgst: round2(tax - cgst),
    subtotal,
    roundOff: round2(total - subtotal),
    total,
    itemsCount: lines.length,
    rxRequired: lines.some((l) => l.medicine && requiresRx(l.medicine)),
    hasErrors: lines.some((l) => !!l.error),
  };
}

/* ---------------- Purchases ---------------- */

export function purchaseLine(i: PurchaseItem) {
  const base = round2(i.qty * i.purchasePrice);
  const discount = round2((base * (i.discountPct || 0)) / 100);
  const taxable = round2(base - discount);
  const tax = round2((taxable * i.gstRate) / 100);
  return { base, discount, taxable, tax, total: round2(taxable + tax) };
}

export function purchaseTotals(items: PurchaseItem[]) {
  const ls = items.map(purchaseLine);
  const s = (f: (x: ReturnType<typeof purchaseLine>) => number) => round2(ls.reduce((a, x) => a + f(x), 0));
  const exact = s((x) => x.total);
  const total = Math.round(exact);
  return { subtotal: s((x) => x.base), discount: s((x) => x.discount), taxable: s((x) => x.taxable), taxTotal: s((x) => x.tax), roundOff: round2(total - exact), total };
}

/** effective cost per strip after discount, spreading cost over free goods */
export const effectiveCost = (i: PurchaseItem) => round2(purchaseLine(i).taxable / Math.max(1, i.qty + i.freeQty));

export const paymentStatus = (paid: number, total: number) => (paid <= 0 ? 'unpaid' : paid + 0.005 >= total ? 'paid' : 'partial');

export const batchValue = (b: Batch, m?: Medicine) => round2((b.quantity / (m?.unitsPerStrip || 1)) * b.purchasePrice);
export const batchMrpValue = (b: Batch, m?: Medicine) => round2((b.quantity / (m?.unitsPerStrip || 1)) * b.mrp);
