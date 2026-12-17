import { useEffect, useMemo, useRef, useState } from 'react';
import { useDb } from '@/store/db';
import { useAuth } from '@/store/auth';
import type { AppNotification, Permission } from '@/types';
import { daysUntil } from '@/utils/date';
import { formatQty, stockOf } from '@/utils/pharmacy';
import { money } from '@/utils/format';

export function usePermissions() {
  const user = useAuth((s) => s.user);
  const perms = useDb((s) => s.settings.permissions);
  return useMemo(() => {
    const set = new Set<Permission>(user ? perms[user.role] ?? [] : []);
    return { can: (p: Permission) => user?.role === 'admin' || set.has(p), role: user?.role };
  }, [user, perms]);
}

/** Simulated first-load latency so skeletons are visible, like a real API. */
export function usePageLoad(ms = 380) {
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setLoading(false), ms);
    return () => clearTimeout(t);
  }, [ms]);
  return loading;
}

export function useDebounce<T>(value: T, ms = 200) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

type HotkeyMap = Record<string, (e: KeyboardEvent) => void>;
/** keys like "F2", "ctrl+k", "Escape". Fires even inside inputs for F-keys and ctrl combos. */
export function useHotkeys(map: HotkeyMap, enabled = true) {
  const ref = useRef(map);
  ref.current = map;
  useEffect(() => {
    if (!enabled) return;
    const h = (e: KeyboardEvent) => {
      const key = `${e.ctrlKey || e.metaKey ? 'ctrl+' : ''}${e.altKey ? 'alt+' : ''}${e.key.length === 1 ? e.key.toLowerCase() : e.key}`;
      const fn = ref.current[key];
      if (!fn) return;
      const t = e.target as HTMLElement;
      const typing = /INPUT|TEXTAREA|SELECT/.test(t.tagName);
      if (typing && !/^F\d+$/.test(e.key) && !key.startsWith('ctrl+') && !key.startsWith('alt+') && e.key !== 'Escape') return;
      e.preventDefault();
      fn(e);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [enabled]);
}

/** Live alerts derived from current state — always consistent with stock & payments. */
export function useNotifications() {
  const medicines = useDb((s) => s.medicines);
  const batches = useDb((s) => s.batches);
  const purchases = useDb((s) => s.purchases);
  const suppliers = useDb((s) => s.suppliers);
  const customers = useDb((s) => s.customers);
  const settings = useDb((s) => s.settings);
  const read = useDb((s) => s.readNotifications);
  return useMemo(() => {
    const list: AppNotification[] = [];
    const now = new Date().toISOString();
    const n = settings.notifications;
    if (n.lowStock)
      medicines.filter((m) => m.active).forEach((m) => {
        const q = stockOf(m.id, batches, settings);
        if (q <= m.reorderLevel)
          list.push({ id: `stock-${m.id}-${q === 0 ? 'out' : 'low'}`, type: 'stock', severity: q === 0 ? 'critical' : 'warning', title: q === 0 ? `${m.name} is out of stock` : `Low stock: ${m.name}`, message: `${formatQty(m, q)} sellable · reorder level ${formatQty(m, m.reorderLevel)}`, link: '/inventory?tab=low', at: now });
      });
    if (n.expiry)
      batches.filter((b) => b.status === 'active' && b.quantity > 0).forEach((b) => {
        const d = daysUntil(b.expiryDate);
        if (d > n.expiryWindowDays) return;
        const m = medicines.find((x) => x.id === b.medicineId);
        const band = d < 0 ? 'expired' : d <= 30 ? '30' : d <= 60 ? '60' : '90';
        list.push({ id: `exp-${b.id}-${band}`, type: 'expiry', severity: d < 0 ? 'critical' : d <= 30 ? 'warning' : 'info', title: d < 0 ? `Expired: ${m?.name} (${b.batchNo})` : `${m?.name} expires in ${d} days`, message: `Batch ${b.batchNo} · ${formatQty(m, b.quantity)} in stock`, link: '/expiry', at: now });
      });
    if (n.payments) {
      suppliers.forEach((s) => {
        const due = purchases.filter((p) => p.supplierId === s.id && p.paymentStatus !== 'paid');
        const overdue = due.filter((p) => daysUntil(p.invoiceDate) + s.paymentTermsDays < 0);
        if (overdue.length) {
          const amt = overdue.reduce((a, p) => a + p.total - p.paid, 0);
          list.push({ id: `pay-${s.id}-${overdue.length}`, type: 'payment', severity: 'warning', title: `Payment overdue: ${s.name}`, message: `${overdue.length} invoice(s) · ${money(amt)} past ${s.paymentTermsDays}-day terms`, link: '/suppliers', at: now });
        }
      });
      customers.filter((c) => c.creditLimit > 0 && c.creditBalance >= c.creditLimit * 0.8).forEach((c) =>
        list.push({ id: `cred-${c.id}-${Math.round(c.creditBalance)}`, type: 'payment', severity: 'info', title: `Credit near limit: ${c.name}`, message: `${money(c.creditBalance)} of ${money(c.creditLimit)} used`, link: '/customers', at: now }),
      );
    }
    const rank = { critical: 0, warning: 1, info: 2 };
    list.sort((a, b) => rank[a.severity] - rank[b.severity]);
    const readSet = new Set(read);
    return { list, unread: list.filter((x) => !readSet.has(x.id)), isRead: (id: string) => readSet.has(id) };
  }, [medicines, batches, purchases, suppliers, customers, settings, read]);
}
