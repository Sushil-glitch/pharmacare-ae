import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download } from 'lucide-react';
import { useDb } from '@/store/db';
import { usePageLoad } from '@/hooks';
import { Button, DataTable, PageHeader, Panel, Skeleton, StatStrip, Tabs, Toolbar, type Column } from '@/components/ui';
import { DateRange, rangePreset, type Range } from '@/components/common/DateRange';
import { AXIS, ChartTooltip, GRID, SERIES } from '@/components/common/chart';
import { localDay, saleCost, saleNet, saleRevenue, saleTax, salesInRange } from '@/features/reports/metrics';
import { batchMrpValue, batchValue, formatQty } from '@/utils/pharmacy';
import { compactMoney, fmtDate, money, round2 } from '@/utils/format';
import { inRange } from '@/utils/date';
import { downloadCSV } from '@/utils/csv';
import { toast } from '@/store/ui';

type Tab = 'sales' | 'purchases' | 'profit' | 'gst' | 'stock' | 'expiry';
const TABS: { value: Tab; label: string }[] = [
  { value: 'sales', label: 'Sales' }, { value: 'purchases', label: 'Purchases' }, { value: 'profit', label: 'Gross profit' },
  { value: 'gst', label: 'GST' }, { value: 'stock', label: 'Stock valuation' }, { value: 'expiry', label: 'Expiry losses' },
];
type AnyRow = Record<string, any>;
const r2 = (o: AnyRow) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? round2(v) : v]));

export default function Reports() {
  const loading = usePageLoad(500);
  const [tab, setTab] = useState<Tab>('sales');
  const [range, setRange] = useState<Range>(rangePreset('30d'));
  const { sales, purchases, suppliers, medicines, batches, movements, expenses, supplierReturns } = useDb();
  const medMap = useMemo(() => new Map(medicines.map((m) => [m.id, m])), [medicines]);
  const supMap = useMemo(() => new Map(suppliers.map((s) => [s.id, s])), [suppliers]);
  const batchMap = useMemo(() => new Map(batches.map((b) => [b.id, b])), [batches]);

  const data = useMemo(() => {
    const rs = salesInRange(sales, range.from, range.to);
    const rp = purchases.filter((p) => inRange(p.invoiceDate, range.from, range.to));
    const rev = rs.reduce((a, s) => a + saleRevenue(s), 0);
    const cogs = rs.reduce((a, s) => a + saleCost(s), 0);
    const exp = expenses.filter((e) => inRange(e.date, range.from, range.to)).reduce((a, e) => a + e.amount, 0);

    // Sales by day
    const daily = new Map<string, AnyRow>();
    rs.forEach((s) => {
      const d = localDay(s.date);
      const r = daily.get(d) ?? { date: d, bills: 0, gross: 0, discount: 0, taxable: 0, gst: 0, net: 0 };
      r.bills++; r.gross += s.gross; r.discount += s.itemDiscount + s.billDiscount; r.taxable += saleRevenue(s); r.gst += saleTax(s); r.net += saleNet(s);
      daily.set(d, r);
    });
    const salesRows = [...daily.values()].sort((a, b) => b.date.localeCompare(a.date)).map(r2);

    // Purchases by supplier
    const bySup = new Map<string, AnyRow>();
    rp.forEach((p) => {
      const r = bySup.get(p.supplierId) ?? { supplier: supMap.get(p.supplierId)?.name ?? '—', invoices: 0, taxable: 0, gst: 0, total: 0, paid: 0, due: 0 };
      r.invoices++; r.taxable += p.subtotal - p.discount; r.gst += p.taxTotal; r.total += p.total; r.paid += p.paid; r.due += p.total - p.paid;
      bySup.set(p.supplierId, r);
    });

    // Profit by medicine
    const byMed = new Map<string, AnyRow>();
    rs.forEach((s) => s.items.forEach((i) => {
      const k = i.baseQty ? (i.baseQty - i.returnedBaseQty) / i.baseQty : 0;
      const r = byMed.get(i.medicineId) ?? { medicine: i.name, units: 0, revenue: 0, cost: 0, profit: 0, margin: 0 };
      r.units += i.baseQty - i.returnedBaseQty; r.revenue += i.taxable * k; r.cost += i.cost * k;
      byMed.set(i.medicineId, r);
    }));
    const profitRows = [...byMed.values()].map((r) => r2({ ...r, profit: r.revenue - r.cost, margin: r.revenue ? ((r.revenue - r.cost) / r.revenue) * 100 : 0 })).sort((a, b) => b.profit - a.profit);

    // GST by rate
    const gst = new Map<number, AnyRow>();
    const g = (rate: number) => gst.get(rate) ?? { rate, outTaxable: 0, outTax: 0, inTaxable: 0, inTax: 0, net: 0 };
    rs.forEach((s) => s.items.forEach((i) => { const k = i.baseQty ? (i.baseQty - i.returnedBaseQty) / i.baseQty : 0; const r = g(i.gstRate); r.outTaxable += i.taxable * k; r.outTax += i.tax * k; gst.set(i.gstRate, r); }));
    rp.forEach((p) => p.items.forEach((i) => { const base = i.qty * i.purchasePrice * (1 - i.discountPct / 100); const r = g(i.gstRate); r.inTaxable += base; r.inTax += (base * i.gstRate) / 100; gst.set(i.gstRate, r); }));
    const gstRows = [...gst.values()].map((r) => r2({ ...r, net: r.outTax - r.inTax })).sort((a, b) => a.rate - b.rate);

    // Stock valuation (current) by category
    const byCat = new Map<string, AnyRow>();
    batches.filter((b) => b.status === 'active' && b.quantity > 0).forEach((b) => {
      const m = medMap.get(b.medicineId);
      const c = m?.category ?? 'Other';
      const r = byCat.get(c) ?? { category: c, batches: 0, products: new Set<string>(), cost: 0, mrp: 0 };
      r.batches++; r.products.add(b.medicineId); r.cost += batchValue(b, m); r.mrp += batchMrpValue(b, m);
      byCat.set(c, r);
    });
    const stockRows = [...byCat.values()].map(({ products, ...r }) => r2({ ...r, products: products.size })).sort((a, b) => b.cost - a.cost);

    // Expiry losses: write-offs in range + supplier returns (pending credit = at risk)
    const lossRows = movements.filter((m) => m.type === 'write_off' && inRange(localDay(m.at), range.from, range.to)).map((m) => {
      const b = batchMap.get(m.batchId); const med = medMap.get(m.medicineId);
      return r2({ date: localDay(m.at), medicine: med?.name ?? '—', batch: b?.batchNo ?? '—', quantity: formatQty(med, -m.qty), value: ((-m.qty) / (med?.unitsPerStrip || 1)) * (b?.purchasePrice ?? 0), note: m.note ?? '' });
    });
    const returnsPending = supplierReturns.filter((r) => r.status === 'pending' && inRange(r.date, range.from, range.to)).reduce((a, r) => a + r.total, 0);

    return { rs, rp, rev, cogs, exp, salesRows, purchaseRows: [...bySup.values()].map(r2), profitRows, gstRows, stockRows, lossRows, returnsPending };
  }, [sales, purchases, expenses, movements, batches, supplierReturns, range, supMap, medMap, batchMap]);

  const exportCsv = () => {
    const map: Record<Tab, AnyRow[]> = { sales: data.salesRows, purchases: data.purchaseRows, profit: data.profitRows, gst: data.gstRows, stock: data.stockRows, expiry: data.lossRows };
    downloadCSV(`report-${tab}-${range.from || 'all'}-${range.to || 'all'}`, map[tab]) ? toast.success('CSV exported') : toast.info('Nothing to export for this period');
  };

  const num = (k: string, label: string, fmt: (v: number) => string = money, hide?: Column<AnyRow>['hideBelow']): Column<AnyRow> => ({ key: k, header: label, cell: (r) => fmt(r[k]), align: 'right', sort: (r) => r[k], hideBelow: hide });
  const txt = (k: string, label: string, f?: (v: string) => string): Column<AnyRow> => ({ key: k, header: label, cell: (r) => <span className="block max-w-[240px] truncate">{f ? f(r[k]) : r[k]}</span>, sort: (r) => r[k] });
  const sumRow = (rows: AnyRow[], keys: string[]) => Object.fromEntries(keys.map((k) => [k, rows.reduce((a, r) => a + (r[k] || 0), 0)]));

  const salesTot = sumRow(data.salesRows, ['bills', 'net', 'gst', 'discount']);
  const gstTot = sumRow(data.gstRows, ['outTax', 'inTax']);
  const stockTot = sumRow(data.stockRows, ['cost', 'mrp', 'batches']);
  const lossTot = sumRow(data.lossRows, ['value']);
  const gp = data.rev - data.cogs;

  const strip = {
    sales: [
      { label: 'Net sales', value: compactMoney(salesTot.net) }, { label: 'Bills', value: salesTot.bills }, { label: 'Avg bill', value: money(salesTot.bills ? salesTot.net / salesTot.bills : 0) },
      { label: 'Output GST', value: compactMoney(salesTot.gst) }, { label: 'Discounts', value: compactMoney(salesTot.discount) }, { label: 'Days with sales', value: data.salesRows.length },
    ],
    purchases: [
      { label: 'Invoices', value: data.rp.length }, { label: 'Purchase value', value: compactMoney(data.rp.reduce((a, p) => a + p.total, 0)) }, { label: 'Input GST', value: compactMoney(data.rp.reduce((a, p) => a + p.taxTotal, 0)) },
      { label: 'Paid', value: compactMoney(data.rp.reduce((a, p) => a + p.paid, 0)) }, { label: 'Outstanding', value: compactMoney(data.rp.reduce((a, p) => a + p.total - p.paid, 0)), tone: 'danger' as const }, { label: 'Suppliers', value: data.purchaseRows.length },
    ],
    profit: [
      { label: 'Revenue (ex-GST)', value: compactMoney(data.rev) }, { label: 'Cost of goods', value: compactMoney(data.cogs) }, { label: 'Gross profit', value: compactMoney(gp), tone: 'success' as const },
      { label: 'Gross margin', value: `${data.rev ? ((gp / data.rev) * 100).toFixed(1) : '0.0'}%` }, { label: 'Expenses', value: compactMoney(data.exp) }, { label: 'Net profit', value: compactMoney(gp - data.exp), tone: gp - data.exp >= 0 ? ('success' as const) : ('danger' as const) },
    ],
    gst: [
      { label: 'Output tax', value: money(gstTot.outTax) }, { label: 'CGST (out)', value: money(gstTot.outTax / 2) }, { label: 'SGST (out)', value: money(gstTot.outTax / 2) },
      { label: 'Input tax credit', value: money(gstTot.inTax) }, { label: 'Net GST payable', value: money(Math.max(0, gstTot.outTax - gstTot.inTax)), tone: 'warning' as const }, { label: 'ITC carry forward', value: money(Math.max(0, gstTot.inTax - gstTot.outTax)) },
    ],
    stock: [
      { label: 'Value at cost', value: compactMoney(stockTot.cost) }, { label: 'Value at MRP', value: compactMoney(stockTot.mrp) }, { label: 'Active batches', value: stockTot.batches },
      { label: 'Categories', value: data.stockRows.length }, { label: 'Markup', value: `${stockTot.cost ? (((stockTot.mrp - stockTot.cost) / stockTot.cost) * 100).toFixed(0) : 0}%`, hint: 'MRP over cost, incl. GST' }, { label: 'As of', value: fmtDate(new Date().toISOString()) },
    ],
    expiry: [
      { label: 'Written off', value: money(lossTot.value), tone: 'danger' as const }, { label: 'Write-off entries', value: data.lossRows.length }, { label: 'Returns awaiting credit', value: money(data.returnsPending), tone: 'warning' as const },
      { label: 'Loss vs revenue', value: `${data.rev ? ((lossTot.value / data.rev) * 100).toFixed(2) : '0.00'}%` }, { label: 'Credited returns', value: supplierReturns.filter((r) => r.status === 'credited').length }, { label: 'Quarantined batches', value: batches.filter((b) => b.status === 'quarantined').length },
    ],
  }[tab];

  const chartData = [...data.salesRows].reverse().map((r) => ({ label: new Date(r.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }), Sales: r.net }));

  return (
    <div className="space-y-4">
      <PageHeader title="Reports" description="Figures reflect live transactions, returns and adjustments." actions={<Button icon={<Download className="h-3.5 w-3.5" />} onClick={exportCsv}>Export CSV</Button>} />
      <Panel>
        <div className="border-b border-line px-3 py-2"><Tabs value={tab} onChange={setTab} tabs={TABS} /></div>
        <Toolbar>{tab === 'stock' ? <span className="text-xs text-slate-500">Current stock position — date range does not apply.</span> : <DateRange value={range} onChange={setRange} />}</Toolbar>
        <div className="p-3"><StatStrip loading={loading} items={strip} /></div>
      </Panel>

      {tab === 'sales' && (
        <Panel title="Daily net sales">
          <div className="h-[220px] px-2 py-3">
            {loading ? <Skeleton className="h-full w-full" /> : chartData.length === 0 ? <p className="py-16 text-center text-xs text-slate-500">No sales in this period</p> : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }} barCategoryGap="20%">
                  <CartesianGrid stroke={GRID} vertical={false} />
                  <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={{ stroke: '#CBD5E1' }} minTickGap={12} />
                  <YAxis tick={AXIS} tickLine={false} axisLine={false} width={52} tickFormatter={compactMoney} />
                  <Tooltip content={<ChartTooltip format={money} />} cursor={{ fill: '#F1F5F9' }} />
                  <Bar animationDuration={600} dataKey="Sales" fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Panel>
      )}

      <Panel>
        {tab === 'sales' && <DataTable loading={loading} rows={data.salesRows} rowKey={(r) => r.date} columns={[txt('date', 'Date', fmtDate), num('bills', 'Bills', String), num('gross', 'Gross', money, 'md'), num('discount', 'Discount', money, 'lg'), num('taxable', 'Taxable', money, 'sm'), num('gst', 'GST', money, 'md'), num('net', 'Net sales')]} empty={{ title: 'No sales in this period' }} />}
        {tab === 'purchases' && <DataTable loading={loading} rows={data.purchaseRows} rowKey={(r) => r.supplier} columns={[txt('supplier', 'Supplier'), num('invoices', 'Invoices', String), num('taxable', 'Taxable', money, 'md'), num('gst', 'GST', money, 'md'), num('total', 'Total'), num('paid', 'Paid', money, 'sm'), num('due', 'Outstanding')]} empty={{ title: 'No purchases in this period' }} />}
        {tab === 'profit' && <DataTable loading={loading} rows={data.profitRows} rowKey={(r) => r.medicine} defaultSort={{ key: 'profit', dir: 'desc' }} columns={[txt('medicine', 'Medicine'), num('units', 'Units sold', String, 'md'), num('revenue', 'Revenue'), num('cost', 'Cost', money, 'sm'), num('profit', 'Gross profit'), num('margin', 'Margin', (v) => `${v.toFixed(1)}%`, 'sm')]} empty={{ title: 'No sales in this period' }} />}
        {tab === 'gst' && <DataTable loading={loading} rows={data.gstRows} rowKey={(r) => String(r.rate)} columns={[{ key: 'rate', header: 'GST rate', cell: (r) => `${r.rate}%` }, num('outTaxable', 'Sales taxable', money, 'md'), num('outTax', 'Output tax'), num('inTaxable', 'Purchase taxable', money, 'md'), num('inTax', 'Input tax'), num('net', 'Net payable')]} empty={{ title: 'No taxable transactions' }} />}
        {tab === 'stock' && <DataTable loading={loading} rows={data.stockRows} rowKey={(r) => r.category} columns={[txt('category', 'Category'), num('products', 'Products', String, 'sm'), num('batches', 'Batches', String, 'md'), num('cost', 'Value at cost'), num('mrp', 'Value at MRP')]} empty={{ title: 'No stock' }} />}
        {tab === 'expiry' && <DataTable loading={loading} rows={data.lossRows} rowKey={(r) => `${r.date}${r.batch}${r.value}`} columns={[txt('date', 'Date', fmtDate), txt('medicine', 'Medicine'), txt('batch', 'Batch'), txt('quantity', 'Quantity'), num('value', 'Loss at cost'), { ...txt('note', 'Note'), hideBelow: 'lg' }]} empty={{ title: 'No expiry write-offs in this period', description: 'Write off expired batches from Expiry management to record losses.' }} />}
      </Panel>
    </div>
  );
}
