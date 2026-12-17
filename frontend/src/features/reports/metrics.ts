import type { Sale, SaleItem } from '@/types';
import { round2 } from '@/utils/format';
import { inRange } from '@/utils/date';

/** fraction of an item still sold (after approved returns) */
const kept = (i: SaleItem) => (i.baseQty ? (i.baseQty - i.returnedBaseQty) / i.baseQty : 0);

export const saleRevenue = (s: Sale) => round2(s.items.reduce((a, i) => a + i.taxable * kept(i), 0));
export const saleCost = (s: Sale) => round2(s.items.reduce((a, i) => a + i.cost * kept(i), 0));
export const saleTax = (s: Sale) => round2(s.items.reduce((a, i) => a + i.tax * kept(i), 0));
export const saleNet = (s: Sale) => round2(s.items.reduce((a, i) => a + i.net * kept(i), 0) + (s.status === 'returned' ? 0 : s.roundOff));

export function dailySeries(sales: Sale[], days: number) {
  const out: { date: string; label: string; sales: number; profit: number; bills: number }[] = [];
  const now = new Date();
  for (let d = days - 1; d >= 0; d--) {
    const dt = new Date(now);
    dt.setDate(now.getDate() - d);
    const key = dt.toLocaleDateString('en-CA');
    out.push({ date: key, label: dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }), sales: 0, profit: 0, bills: 0 });
  }
  const idx = new Map(out.map((o, i) => [o.date, i]));
  sales.forEach((s) => {
    const i = idx.get(new Date(s.date).toLocaleDateString('en-CA'));
    if (i === undefined) return;
    out[i].sales = round2(out[i].sales + saleNet(s));
    out[i].profit = round2(out[i].profit + saleRevenue(s) - saleCost(s));
    out[i].bills += 1;
  });
  return out;
}

export const localDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA');
export const salesInRange = (sales: Sale[], from?: string, to?: string) => sales.filter((s) => inRange(localDay(s.date), from, to));
