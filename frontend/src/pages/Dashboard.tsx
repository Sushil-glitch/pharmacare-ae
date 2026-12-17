import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowRight, PackagePlus, ScanBarcode } from 'lucide-react';
import { useDb } from '@/store/db';
import { useAuth } from '@/store/auth';
import { usePageLoad, usePermissions } from '@/hooks';
import { Button, Cell, DataTable, EmptyState, PageHeader, Panel, Skeleton, StatStrip, type Column } from '@/components/ui';
import { ExpiryBadge, SaleStatusBadge } from '@/components/common/status';
import { AXIS, ChartTooltip, GRID, Legend, SERIES } from '@/components/common/chart';
import { dailySeries, saleCost, saleNet, saleRevenue, salesInRange } from '@/features/reports/metrics';
import { batchValue, formatQty, stockOf } from '@/utils/pharmacy';
import { compactMoney, fmtNum, fmtTime, fmtDate, money } from '@/utils/format';
import { addDays, daysUntil, isoDate, today } from '@/utils/date';
import type { Sale } from '@/types';

export default function Dashboard() {
  const loading = usePageLoad(450);
  const nav = useNavigate();
  const user = useAuth((s) => s.user)!;
  const { can } = usePermissions();
  const { sales, medicines, batches, settings } = useDb();

  const d = useMemo(() => {
    const todays = salesInRange(sales, today(), today());
    const last30 = salesInRange(sales, isoDate(addDays(new Date(), -29)), today());
    const rev30 = last30.reduce((a, s) => a + saleRevenue(s), 0);
    const profit30 = rev30 - last30.reduce((a, s) => a + saleCost(s), 0);
    const medMap = new Map(medicines.map((m) => [m.id, m]));
    const live = batches.filter((b) => b.status === 'active' && b.quantity > 0);
    const expiring = live.filter((b) => daysUntil(b.expiryDate) <= 90).sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
    const low = medicines.filter((m) => m.active).map((m) => ({ m, q: stockOf(m.id, batches, settings) })).filter((x) => x.q <= x.m.reorderLevel).sort((a, b) => a.q - b.q);
    const modes = { cash: 0, upi: 0, card: 0, credit: 0 };
    last30.forEach((s) => s.payments.forEach((p) => (modes[p.mode] += p.amount)));
    return {
      todayAmt: todays.reduce((a, s) => a + saleNet(s), 0),
      todayBills: todays.length,
      rev30, profit30,
      margin: rev30 ? (profit30 / rev30) * 100 : 0,
      stockValue: live.reduce((a, b) => a + batchValue(b, medMap.get(b.medicineId)), 0),
      expiring, low, medMap,
      series: dailySeries(sales, 14),
      modes: [
        { mode: 'Cash', amount: modes.cash }, { mode: 'UPI', amount: modes.upi }, { mode: 'Card', amount: modes.card }, { mode: 'Credit', amount: modes.credit },
      ],
    };
  }, [sales, medicines, batches, settings]);

  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const cols: Column<Sale>[] = [
    { key: 'inv', header: 'Invoice', cell: (s) => <Cell title={s.invoiceNo} sub={`${fmtDate(s.date)} · ${fmtTime(s.date)}`} /> },
    { key: 'cust', header: 'Customer', cell: (s) => <span className="block max-w-[180px] truncate">{s.customerName}</span>, hideBelow: 'sm' },
    { key: 'items', header: 'Items', cell: (s) => s.items.length, align: 'right', hideBelow: 'md' },
    { key: 'mode', header: 'Payment', cell: (s) => <span className="uppercase text-xs text-slate-600">{s.payments.map((p) => p.mode).join(' + ')}</span>, hideBelow: 'md' },
    { key: 'status', header: 'Status', cell: (s) => SaleStatusBadge(s.status), hideBelow: 'lg' },
    { key: 'amt', header: 'Amount', cell: (s) => <span className="font-medium">{money(s.total)}</span>, align: 'right' },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title={`${greet}, ${user.name.startsWith('Dr.') ? user.name : user.name.split(' ')[0]}`}
        description={new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
        actions={
          <>
            {can('purchases') && <Button icon={<PackagePlus className="h-3.5 w-3.5" />} onClick={() => nav('/purchases/new')}>New purchase</Button>}
            {can('pos') && <Button variant="primary" icon={<ScanBarcode className="h-3.5 w-3.5" />} onClick={() => nav('/pos')}>New bill</Button>}
          </>
        }
      />
      <StatStrip
        loading={loading}
        items={[
          { label: "Today's sales", value: money(d.todayAmt), hint: `${d.todayBills} bills` },
          { label: 'Revenue · 30d', value: compactMoney(d.rev30), hint: 'excl. GST' },
          { label: 'Gross profit · 30d', value: compactMoney(d.profit30), hint: `${d.margin.toFixed(1)}% margin`, tone: 'success' },
          { label: 'Stock value', value: compactMoney(d.stockValue), hint: 'at purchase cost' },
          { label: 'Expiring ≤ 90d', value: fmtNum(d.expiring.length), hint: `${d.expiring.filter((b) => daysUntil(b.expiryDate) < 0).length} already expired`, tone: d.expiring.length ? 'warning' : 'default' },
          { label: 'Low stock', value: fmtNum(d.low.length), hint: `${d.low.filter((x) => x.q === 0).length} out of stock`, tone: d.low.length ? 'danger' : 'default' },
        ]}
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Panel className="xl:col-span-2" title="Sales & gross profit" description="Last 14 days" actions={<Legend items={[{ label: 'Sales', color: SERIES[0] }, { label: 'Gross profit', color: SERIES[1] }]} />}>
          <div className="h-[260px] px-2 py-3">
            {loading ? <Skeleton className="h-full w-full" /> : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={d.series} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gSales" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={SERIES[0]} stopOpacity={0.16} /><stop offset="100%" stopColor={SERIES[0]} stopOpacity={0} /></linearGradient>
                  </defs>
                  <CartesianGrid stroke={GRID} vertical={false} />
                  <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={{ stroke: '#CBD5E1' }} interval="preserveStartEnd" minTickGap={16} />
                  <YAxis tick={AXIS} tickLine={false} axisLine={false} width={52} tickFormatter={compactMoney} />
                  <Tooltip content={<ChartTooltip format={money} />} cursor={{ stroke: '#94A3B8', strokeDasharray: '3 3' }} />
                  <Area animationDuration={600} type="monotone" dataKey="sales" name="Sales" stroke={SERIES[0]} strokeWidth={2} fill="url(#gSales)" activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }} />
                  <Area animationDuration={600} type="monotone" dataKey="profit" name="Gross profit" stroke={SERIES[1]} strokeWidth={2} fill="none" activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </Panel>
        <Panel title="Payment mix" description="Collections · last 30 days">
          <div className="h-[260px] px-2 py-3">
            {loading ? <Skeleton className="h-full w-full" /> : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={d.modes} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }} barCategoryGap={14}>
                  <CartesianGrid stroke={GRID} horizontal={false} />
                  <XAxis type="number" tick={AXIS} tickLine={false} axisLine={false} tickFormatter={compactMoney} />
                  <YAxis type="category" dataKey="mode" tick={AXIS} tickLine={false} axisLine={false} width={48} />
                  <Tooltip content={<ChartTooltip format={money} />} cursor={{ fill: '#F1F5F9' }} />
                  <Bar animationDuration={600} dataKey="amount" name="Collected" fill={SERIES[0]} radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Panel className="xl:col-span-2" title="Recent transactions" actions={can('billing.history') && <Link to="/billing" className="flex items-center gap-1 text-xs font-medium text-primary hover:underline">View all <ArrowRight className="h-3 w-3" /></Link>}>
          <DataTable columns={cols} rows={sales.slice(0, 8)} rowKey={(s) => s.id} loading={loading} pageSize={8} dense onRowClick={can('billing.history') ? (s) => nav(`/billing?invoice=${encodeURIComponent(s.invoiceNo)}`) : undefined} />
        </Panel>
        <div className="flex min-w-0 flex-col gap-4">
          <Panel title="Expiry alerts" actions={can('expiry') && <Link to="/expiry" className="text-xs font-medium text-primary hover:underline">Manage</Link>}>
            {loading ? <ListSkeleton /> : d.expiring.length === 0 ? <EmptyState title="No batches near expiry" className="py-6" /> : (
              <ul className="divide-y divide-line">
                {d.expiring.slice(0, 5).map((b) => {
                  const m = d.medMap.get(b.medicineId);
                  return (
                    <li key={b.id} className="flex items-center gap-3 px-4 py-2">
                      <div className="min-w-0 flex-1"><div className="truncate text-[13px] font-medium">{m?.name}</div><div className="truncate text-[11px] text-slate-500">Batch {b.batchNo} · {formatQty(m, b.quantity)}</div></div>
                      <ExpiryBadge date={b.expiryDate} />
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
          <Panel title="Low stock" actions={can('inventory') && <Link to="/inventory?tab=low" className="text-xs font-medium text-primary hover:underline">View</Link>}>
            {loading ? <ListSkeleton /> : d.low.length === 0 ? <EmptyState title="Stock levels are healthy" className="py-6" /> : (
              <ul className="divide-y divide-line">
                {d.low.slice(0, 5).map(({ m, q }) => (
                  <li key={m.id} className="flex items-center gap-3 px-4 py-2">
                    <div className="min-w-0 flex-1"><div className="truncate text-[13px] font-medium">{m.name}</div><div className="truncate text-[11px] text-slate-500">Reorder at {formatQty(m, m.reorderLevel)}</div></div>
                    <span className={q === 0 ? 'shrink-0 text-xs font-medium text-red-600' : 'shrink-0 text-xs font-medium text-amber-700'}>{q === 0 ? 'Out of stock' : formatQty(m, q)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

const ListSkeleton = () => (
  <div className="space-y-3 p-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-4 w-full" />)}</div>
);
