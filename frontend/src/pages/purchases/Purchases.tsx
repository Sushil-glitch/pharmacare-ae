import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, IndianRupee, Plus } from 'lucide-react';
import type { Purchase } from '@/types';
import { useDb } from '@/store/db';
import { usePageLoad } from '@/hooks';
import { Button, Cell, DataTable, DescList, Drawer, PageHeader, Panel, SearchInput, Select, StatStrip, Toolbar, type Column } from '@/components/ui';
import { PaymentBadge } from '@/components/common/status';
import { DateRange, rangePreset, type Range } from '@/components/common/DateRange';
import { SupplierPayModal } from '@/features/suppliers/PayModal';
import { purchaseLine } from '@/utils/pharmacy';
import { compactMoney, fmtDate, money, round2 } from '@/utils/format';
import { inRange } from '@/utils/date';
import { downloadCSV } from '@/utils/csv';

export default function Purchases() {
  const loading = usePageLoad();
  const nav = useNavigate();
  const { purchases, suppliers, medicines, supplierPayments } = useDb();
  const supMap = useMemo(() => new Map(suppliers.map((s) => [s.id, s])), [suppliers]);
  const medMap = useMemo(() => new Map(medicines.map((m) => [m.id, m])), [medicines]);
  const [q, setQ] = useState('');
  const [sup, setSup] = useState('');
  const [status, setStatus] = useState('');
  const [range, setRange] = useState<Range>(rangePreset('all'));
  const [viewId, setViewId] = useState<string | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const view = purchases.find((p) => p.id === viewId) ?? null;

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return purchases.filter((p) => (!t || p.invoiceNo.toLowerCase().includes(t) || supMap.get(p.supplierId)?.name.toLowerCase().includes(t)) && (!sup || p.supplierId === sup) && (!status || p.paymentStatus === status) && inRange(p.invoiceDate, range.from, range.to));
  }, [purchases, q, sup, status, range, supMap]);
  const due = round2(rows.reduce((a, p) => a + p.total - p.paid, 0));

  const cols: Column<Purchase>[] = [
    { key: 'inv', header: 'Invoice', cell: (p) => <Cell title={p.invoiceNo} sub={fmtDate(p.invoiceDate)} />, sort: (p) => p.invoiceDate },
    { key: 'sup', header: 'Supplier', cell: (p) => <Cell title={<span className="font-normal">{supMap.get(p.supplierId)?.name}</span>} />, sort: (p) => supMap.get(p.supplierId)?.name ?? '' },
    { key: 'items', header: 'Items', cell: (p) => p.items.length, align: 'right', hideBelow: 'md' },
    { key: 'tax', header: 'GST', cell: (p) => money(p.taxTotal), align: 'right', hideBelow: 'lg' },
    { key: 'total', header: 'Total', cell: (p) => <span className="font-medium">{money(p.total)}</span>, align: 'right', sort: (p) => p.total },
    { key: 'due', header: 'Balance', cell: (p) => (p.total - p.paid > 0 ? <span className="text-red-600">{money(p.total - p.paid)}</span> : '—'), align: 'right', hideBelow: 'sm', sort: (p) => p.total - p.paid },
    { key: 'st', header: 'Payment', cell: (p) => PaymentBadge(p.paymentStatus) },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Purchases"
        description="Supplier invoices. Saving a purchase adds batches to inventory automatically."
        actions={
          <>
            <Button icon={<Download className="h-3.5 w-3.5" />} onClick={() => downloadCSV('purchases', rows.map((p) => ({ Invoice: p.invoiceNo, Date: p.invoiceDate, Supplier: supMap.get(p.supplierId)?.name, Items: p.items.length, Taxable: round2(p.subtotal - p.discount), GST: p.taxTotal, Total: p.total, Paid: p.paid, Balance: round2(p.total - p.paid), Status: p.paymentStatus })))}>Export</Button>
            <Button variant="primary" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => nav('/purchases/new')}>New purchase</Button>
          </>
        }
      />
      <StatStrip loading={loading} items={[
        { label: 'Invoices', value: rows.length },
        { label: 'Purchase value', value: compactMoney(rows.reduce((a, p) => a + p.total, 0)) },
        { label: 'Input GST', value: compactMoney(rows.reduce((a, p) => a + p.taxTotal, 0)) },
        { label: 'Paid', value: compactMoney(rows.reduce((a, p) => a + p.paid, 0)) },
        { label: 'Outstanding', value: money(due), tone: due > 0 ? 'danger' : 'default' },
        { label: 'Unpaid invoices', value: rows.filter((p) => p.paymentStatus !== 'paid').length },
      ]} />
      <Panel>
        <Toolbar>
          <SearchInput value={q} onChange={setQ} placeholder="Invoice or supplier…" />
          <Select className="w-52" value={sup} onChange={(e) => setSup(e.target.value)} aria-label="Supplier"><option value="">All suppliers</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
          <Select className="w-32" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Payment status"><option value="">Any status</option><option value="paid">Paid</option><option value="partial">Partial</option><option value="unpaid">Unpaid</option></Select>
          <DateRange value={range} onChange={setRange} />
        </Toolbar>
        <DataTable columns={cols} rows={rows} rowKey={(p) => p.id} loading={loading} onRowClick={(p) => setViewId(p.id)} defaultSort={{ key: 'inv', dir: 'desc' }} empty={{ title: 'No purchases found', action: <Button variant="primary" onClick={() => nav('/purchases/new')}>Record purchase</Button> }} />
      </Panel>

      <Drawer
        open={!!view}
        onClose={() => setViewId(null)}
        size="lg"
        title={view ? `Purchase ${view.invoiceNo}` : ''}
        description={view ? supMap.get(view.supplierId)?.name : ''}
        footer={view && view.paymentStatus !== 'paid' && <Button variant="primary" icon={<IndianRupee className="h-3.5 w-3.5" />} onClick={() => setPayOpen(true)}>Record payment</Button>}
      >
        {view && (
          <div className="space-y-5">
            <DescList cols={3} items={[
              { label: 'Invoice date', value: fmtDate(view.invoiceDate) },
              { label: 'Recorded by', value: view.createdBy },
              { label: 'Payment', value: PaymentBadge(view.paymentStatus) },
              { label: 'Total', value: money(view.total) },
              { label: 'Paid', value: money(view.paid) },
              { label: 'Balance', value: money(view.total - view.paid) },
            ]} />
            <div className="overflow-x-auto rounded-md border border-line">
              <table className="w-full min-w-[620px] text-[13px]">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                  <tr><th className="px-3 py-2 text-left">Item</th><th className="px-3 py-2 text-left">Batch / Exp</th><th className="px-3 py-2 text-right">Qty + Free</th><th className="px-3 py-2 text-right">Rate</th><th className="px-3 py-2 text-right">GST</th><th className="px-3 py-2 text-right">Amount</th></tr>
                </thead>
                <tbody>
                  {view.items.map((i, k) => (
                    <tr key={k} className="border-t border-line">
                      <td className="px-3 py-2"><Cell title={medMap.get(i.medicineId)?.name} sub={i.discountPct ? `${i.discountPct}% trade discount` : undefined} /></td>
                      <td className="px-3 py-2"><Cell title={<span className="font-normal">{i.batchNo}</span>} sub={fmtDate(i.expiryDate)} /></td>
                      <td className="px-3 py-2 text-right tabular">{i.qty}{i.freeQty ? ` + ${i.freeQty}` : ''}</td>
                      <td className="px-3 py-2 text-right tabular">{money(i.purchasePrice)}</td>
                      <td className="px-3 py-2 text-right tabular">{i.gstRate}%</td>
                      <td className="px-3 py-2 text-right font-medium tabular">{money(purchaseLine(i).total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="ml-auto w-full max-w-xs space-y-1 text-[13px]">
              {[['Subtotal', view.subtotal], ['Discount', -view.discount], ['GST', view.taxTotal]].map(([k, v]) => <div key={k} className="flex justify-between text-slate-600"><span>{k}</span><span className="tabular">{money(Number(v))}</span></div>)}
              <div className="flex justify-between border-t border-line pt-1 font-semibold"><span>Total</span><span className="tabular">{money(view.total)}</span></div>
            </div>
            <div>
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Payments</div>
              {supplierPayments.filter((p) => p.purchaseId === view.id).length === 0 ? <p className="text-xs text-slate-500">No payments recorded.</p> : (
                <ul className="divide-y divide-line rounded-md border border-line">
                  {supplierPayments.filter((p) => p.purchaseId === view.id).map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2 text-[13px]"><span className="min-w-0 truncate">{fmtDate(p.date)} · {p.mode.toUpperCase()}{p.reference ? ` · ${p.reference}` : ''}</span><span className="shrink-0 font-medium tabular">{money(p.amount)}</span></li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </Drawer>
      {view && <SupplierPayModal open={payOpen} onClose={() => setPayOpen(false)} supplierId={view.supplierId} purchaseId={view.id} due={round2(view.total - view.paid)} title={`${view.invoiceNo} · ${supMap.get(view.supplierId)?.name}`} />}
    </div>
  );
}
