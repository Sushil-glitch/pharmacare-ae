import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Download, Eye, Printer, Undo2 } from 'lucide-react';
import type { Sale } from '@/types';
import { useDb } from '@/store/db';
import { usePageLoad, usePermissions } from '@/hooks';
import { Button, Cell, DataTable, PageHeader, Panel, SearchInput, Select, StatStrip, Toolbar, type Column } from '@/components/ui';
import { SaleStatusBadge } from '@/components/common/status';
import { DateRange, rangePreset, type Range } from '@/components/common/DateRange';
import { InvoiceModal } from '@/features/invoice/InvoiceModal';
import { printInvoice } from '@/features/invoice/Invoice';
import { salesInRange } from '@/features/reports/metrics';
import { downloadCSV } from '@/utils/csv';
import { fmtDate, fmtTime, money } from '@/utils/format';
import { toast } from '@/store/ui';

export default function BillingHistory() {
  const loading = usePageLoad();
  const nav = useNavigate();
  const { can } = usePermissions();
  const [params, setParams] = useSearchParams();
  const sales = useDb((s) => s.sales);
  const settings = useDb((s) => s.settings);
  const [q, setQ] = useState('');
  const [range, setRange] = useState<Range>(rangePreset('30d'));
  const [mode, setMode] = useState('');
  const [status, setStatus] = useState('');
  const [view, setView] = useState<Sale | null>(null);

  useEffect(() => {
    const inv = params.get('invoice');
    if (inv) {
      const s = sales.find((x) => x.invoiceNo === inv);
      if (s) setView(s);
    }
  }, [params, sales]);

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return salesInRange(sales, range.from, range.to).filter(
      (s) =>
        (!t || s.invoiceNo.toLowerCase().includes(t) || s.customerName.toLowerCase().includes(t) || (s.customerPhone ?? '').includes(t)) &&
        (!mode || s.payments.some((p) => p.mode === mode)) &&
        (!status || s.status === status),
    );
  }, [sales, q, range, mode, status]);
  const total = rows.reduce((a, s) => a + s.total, 0);

  const cols: Column<Sale>[] = [
    { key: 'inv', header: 'Invoice', cell: (s) => <Cell title={s.invoiceNo} sub={`${fmtDate(s.date)} · ${fmtTime(s.date)}`} />, sort: (s) => s.date },
    { key: 'cust', header: 'Customer', cell: (s) => <Cell title={s.customerName} sub={s.customerPhone} />, sort: (s) => s.customerName },
    { key: 'items', header: 'Items', cell: (s) => s.items.length, align: 'right', hideBelow: 'md' },
    { key: 'pay', header: 'Payment', cell: (s) => <span className="text-xs uppercase text-slate-600">{s.payments.map((p) => p.mode).join(' + ')}</span>, hideBelow: 'md' },
    { key: 'cashier', header: 'Billed by', cell: (s) => <span className="block max-w-[140px] truncate">{s.cashier}</span>, hideBelow: 'lg' },
    { key: 'status', header: 'Status', cell: (s) => SaleStatusBadge(s.status), hideBelow: 'sm' },
    { key: 'total', header: 'Amount', cell: (s) => <span className="font-medium">{money(s.total)}</span>, align: 'right', sort: (s) => s.total },
    {
      key: 'act', header: '', align: 'right', width: '110px',
      cell: (s) => (
        <div className="flex justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
          <Button iconOnly size="xs" variant="ghost" aria-label="View invoice" title="View" icon={<Eye className="h-3.5 w-3.5" />} onClick={() => setView(s)} />
          <Button iconOnly size="xs" variant="ghost" aria-label="Print invoice" title="Print" icon={<Printer className="h-3.5 w-3.5" />} onClick={() => printInvoice(s, settings, settings.invoice.defaultFormat)} />
          {can('returns') && s.status !== 'returned' && <Button iconOnly size="xs" variant="ghost" aria-label="Create return" title="Return" icon={<Undo2 className="h-3.5 w-3.5" />} onClick={() => nav(`/returns?invoice=${encodeURIComponent(s.invoiceNo)}`)} />}
        </div>
      ),
    },
  ];

  const exportCsv = () => {
    const ok = downloadCSV(`billing-${range.from || 'all'}-${range.to || 'all'}`, rows.map((s) => ({ Invoice: s.invoiceNo, Date: fmtDate(s.date), Time: fmtTime(s.date), Customer: s.customerName, Phone: s.customerPhone ?? '', Items: s.items.length, Taxable: s.taxable, CGST: s.cgst, SGST: s.sgst, Discount: s.itemDiscount + s.billDiscount, Total: s.total, Payment: s.payments.map((p) => `${p.mode}:${p.amount}`).join(' | '), Status: s.status, Cashier: s.cashier })));
    ok ? toast.success('CSV exported', `${rows.length} invoices`) : toast.info('Nothing to export');
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Billing history" description="All invoices with reprint, PDF and return actions." actions={<Button icon={<Download className="h-3.5 w-3.5" />} onClick={exportCsv}>Export CSV</Button>} />
      <StatStrip loading={loading} items={[
        { label: 'Invoices', value: rows.length },
        { label: 'Billed amount', value: money(total) },
        { label: 'Average bill', value: money(rows.length ? total / rows.length : 0) },
        { label: 'Credit bills', value: rows.filter((s) => s.status === 'credit').length },
        { label: 'Returns', value: rows.filter((s) => s.status.includes('returned')).length },
        { label: 'Discount given', value: money(rows.reduce((a, s) => a + s.itemDiscount + s.billDiscount, 0)) },
      ]} />
      <Panel>
        <Toolbar>
          <SearchInput value={q} onChange={setQ} placeholder="Invoice, customer or mobile…" />
          <DateRange value={range} onChange={setRange} />
          <Select className="w-32" value={mode} onChange={(e) => setMode(e.target.value)} aria-label="Payment mode">
            <option value="">All modes</option><option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option><option value="credit">Credit</option>
          </Select>
          <Select className="w-40" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
            <option value="">All statuses</option><option value="paid">Paid</option><option value="credit">Credit</option><option value="partially_returned">Partially returned</option><option value="returned">Returned</option>
          </Select>
        </Toolbar>
        <DataTable columns={cols} rows={rows} rowKey={(s) => s.id} loading={loading} onRowClick={setView} defaultSort={{ key: 'inv', dir: 'desc' }} empty={{ title: 'No invoices found', description: 'Adjust the date range or filters.' }} />
      </Panel>
      <InvoiceModal sale={view} onClose={() => { setView(null); if (params.get('invoice')) setParams({}, { replace: true }); }} />
    </div>
  );
}
