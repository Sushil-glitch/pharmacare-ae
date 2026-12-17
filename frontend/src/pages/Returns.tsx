import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, Plus, Search, Undo2, X } from 'lucide-react';
import type { ItemCondition, Sale, SaleReturn } from '@/types';
import { useDb } from '@/store/db';
import { usePageLoad, usePermissions } from '@/hooks';
import { Alert, Badge, Button, Cell, DataTable, DescList, Drawer, Field, Input, Modal, PageHeader, Panel, SearchInput, Select, StatStrip, Tabs, Textarea, Toolbar, type Column } from '@/components/ui';
import { ReturnStatusBadge, SaleStatusBadge } from '@/components/common/status';
import { returnService } from '@/services';
import { errorMessage } from '@/services/client';
import { toast } from '@/store/ui';
import { fmtDate, fmtDateTime, money, round2, titleCase } from '@/utils/format';
import { daysUntil } from '@/utils/date';

type Tab = 'pending' | 'approved' | 'rejected' | 'all';

function NewReturnModal({ open, onClose, initialInvoice }: { open: boolean; onClose: () => void; initialInvoice?: string }) {
  const sales = useDb((s) => s.sales);
  const returns = useDb((s) => s.returns);
  const [inv, setInv] = useState('');
  const [sale, setSale] = useState<Sale | null>(null);
  const [lookupErr, setLookupErr] = useState('');
  const [qty, setQty] = useState<Record<number, string>>({});
  const [cond, setCond] = useState<Record<number, ItemCondition>>({});
  const [reason, setReason] = useState('');
  const [refundMode, setRefundMode] = useState<SaleReturn['refundMode']>('cash');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const lookup = (no: string) => {
    setLookupErr('');
    const s = sales.find((x) => x.invoiceNo.toLowerCase() === no.trim().toLowerCase() || x.invoiceNo.toLowerCase().endsWith(no.trim().toLowerCase().padStart(5, '0')));
    if (!s) { setSale(null); return setLookupErr('No invoice found with that number'); }
    if (s.status === 'returned') { setSale(null); return setLookupErr('This invoice has already been fully returned'); }
    setSale(s);
    setQty({});
    setCond({});
    const m = s.payments[0]?.mode ?? 'cash';
    setRefundMode(s.payments.some((p) => p.mode === 'credit') || m === 'credit' ? 'credit_note' : m);
  };
  useEffect(() => {
    if (!open) return;
    setInv(initialInvoice ?? ''); setSale(null); setReason(''); setErr(''); setLookupErr('');
    if (initialInvoice) lookup(initialInvoice);
  }, [open, initialInvoice]);

  const pendingQty = (idx: number) => returns.filter((r) => r.saleId === sale?.id && r.status === 'pending').flatMap((r) => r.items).filter((i) => i.itemIndex === idx).reduce((a, i) => a + i.baseQty, 0);
  const lines = sale ? sale.items.map((it, idx) => ({ it, idx, max: it.baseQty - it.returnedBaseQty - pendingQty(idx), q: parseInt(qty[idx] ?? '') || 0 })) : [];
  const amount = round2(lines.reduce((a, l) => a + (l.it.net / l.it.baseQty) * Math.min(l.q, Math.max(0, l.max)), 0));
  const ageDays = sale ? -daysUntil(sale.date) : 0;

  const submit = async () => {
    setErr('');
    if (!sale) return setErr('Look up an invoice first');
    const items = lines.filter((l) => l.q > 0);
    if (!items.length) return setErr('Enter a return quantity for at least one item');
    const bad = items.find((l) => l.q > l.max);
    if (bad) return setErr(`${bad.it.name}: maximum returnable is ${bad.max}`);
    if (reason.trim().length < 3) return setErr('Enter the reason for return');
    if (refundMode === 'credit_note' && !sale.customerId) return setErr('Credit notes need a registered customer');
    setBusy(true);
    try {
      const r = await returnService.create({ saleId: sale.id, invoiceNo: sale.invoiceNo, customerName: sale.customerName, reason: reason.trim(), refundMode, items: items.map((l) => ({ itemIndex: l.idx, medicineId: l.it.medicineId, name: l.it.name, baseQty: l.q, amount: 0, condition: cond[l.idx] ?? 'resellable' })) });
      toast.success('Return request created', `${r.returnNo} · ${money(r.amount)} — awaiting approval`);
      onClose();
    } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={onClose} size="lg" title="New return" description="Look up the original invoice, then choose items and quantities." footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!sale} onClick={submit}>Submit for approval{amount ? ` · ${money(amount)}` : ''}</Button></>}>
      <div className="space-y-4">
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); lookup(inv); }}>
          <Input className="flex-1" value={inv} onChange={(e) => setInv(e.target.value)} placeholder="Invoice no. e.g. PC/25-26/00123 or 123" leading={<Search className="h-3.5 w-3.5" />} autoFocus />
          <Button type="submit">Find invoice</Button>
        </form>
        {lookupErr && <Alert tone="danger">{lookupErr}</Alert>}
        {sale && (
          <>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md bg-slate-50 px-3 py-2 text-xs">
              <b className="text-ink">{sale.invoiceNo}</b><span>{fmtDateTime(sale.date)}</span><span>{sale.customerName}</span><span>{money(sale.total)}</span>{SaleStatusBadge(sale.status)}
            </div>
            {ageDays > 7 && <Alert tone="warning">This invoice is {ageDays} days old — beyond the 7-day return policy. Approval is at the manager's discretion.</Alert>}
            <div className="overflow-x-auto rounded-md border border-line">
              <table className="w-full min-w-[600px] text-[13px]">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500"><tr><th className="px-3 py-2 text-left">Item</th><th className="px-3 py-2 text-right">Sold</th><th className="px-3 py-2 text-right">Returnable</th><th className="w-24 px-3 py-2">Return qty</th><th className="w-44 px-3 py-2 text-left">Condition</th><th className="px-3 py-2 text-right">Refund</th></tr></thead>
                <tbody>
                  {lines.map(({ it, idx, max, q }) => (
                    <tr key={idx} className="border-t border-line">
                      <td className="px-3 py-2"><Cell title={it.name} sub={`${it.qty} ${it.unit} · batch ${it.allocations.map((a) => a.batchNo).join(', ')}`} /></td>
                      <td className="px-3 py-2 text-right tabular">{it.baseQty}</td>
                      <td className="px-3 py-2 text-right tabular">{Math.max(0, max)}</td>
                      <td className="px-3 py-2"><Input type="number" min={0} max={max} disabled={max <= 0} value={qty[idx] ?? ''} invalid={q > max} placeholder="0" onChange={(e) => setQty({ ...qty, [idx]: e.target.value })} aria-label={`Return quantity for ${it.name}`} /></td>
                      <td className="px-3 py-2"><Select value={cond[idx] ?? 'resellable'} disabled={max <= 0} onChange={(e) => setCond({ ...cond, [idx]: e.target.value as ItemCondition })} aria-label="Condition"><option value="resellable">Sealed, resellable</option><option value="damaged">Damaged, opened</option><option value="expired">Expired</option></Select></td>
                      <td className="px-3 py-2 text-right tabular">{money((it.net / it.baseQty) * Math.min(q, Math.max(0, max)))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-slate-500">Quantities are in base units (tablets / units). Only sealed items inspected as resellable are restocked on approval.</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Reason" required><Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Doctor changed medication" /></Field>
              <Field label="Refund mode"><Select value={refundMode} onChange={(e) => setRefundMode(e.target.value as typeof refundMode)}><option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card reversal</option><option value="credit_note" disabled={!sale.customerId}>Credit note / adjust dues</option></Select></Field>
            </div>
          </>
        )}
        {err && <Alert tone="danger">{err}</Alert>}
      </div>
    </Modal>
  );
}

export default function Returns() {
  const loading = usePageLoad();
  const { can } = usePermissions();
  const [params, setParams] = useSearchParams();
  const returns = useDb((s) => s.returns);
  const sales = useDb((s) => s.sales);
  const [tab, setTab] = useState<Tab>('pending');
  const [q, setQ] = useState('');
  const [newOpen, setNewOpen] = useState(false);
  const [viewId, setViewId] = useState<string | null>(null);
  const [inspect, setInspect] = useState<ItemCondition[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'a' | 'r' | null>(null);
  const view = returns.find((r) => r.id === viewId);
  const initialInvoice = params.get('invoice') ?? undefined;

  useEffect(() => { if (initialInvoice) setNewOpen(true); }, [initialInvoice]);
  useEffect(() => { if (view) { setInspect(view.items.map((i) => i.condition)); setNote(''); } }, [viewId]);

  const rows = useMemo(() => returns.filter((r) => (tab === 'all' || r.status === tab) && (!q || [r.returnNo, r.invoiceNo, r.customerName].some((x) => x.toLowerCase().includes(q.toLowerCase())))), [returns, tab, q]);
  const decide = async (approve: boolean) => {
    if (!view) return;
    if (!approve && !note.trim()) return toast.error('Add a note', 'A reason is required to reject.');
    setBusy(approve ? 'a' : 'r');
    try {
      if (approve) await returnService.approve(view.id, inspect, note.trim() || undefined);
      else await returnService.reject(view.id, note.trim());
      toast.success(approve ? 'Return approved' : 'Return rejected', approve ? `Refund ${money(view.amount)} via ${titleCase(view.refundMode)}` : view.returnNo);
    } catch (e) { toast.error('Action failed', errorMessage(e)); } finally { setBusy(null); }
  };

  const cols: Column<SaleReturn>[] = [
    { key: 'no', header: 'Return', cell: (r) => <Cell title={r.returnNo} sub={fmtDateTime(r.createdAt)} />, sort: (r) => r.createdAt },
    { key: 'inv', header: 'Invoice', cell: (r) => <Cell title={<span className="font-normal">{r.invoiceNo}</span>} sub={r.customerName} /> },
    { key: 'type', header: 'Type', cell: (r) => <Badge tone={r.type === 'full' ? 'violet' : 'neutral'}>{titleCase(r.type)}</Badge>, hideBelow: 'md' },
    { key: 'items', header: 'Items', cell: (r) => <span className="block max-w-[220px] truncate text-slate-600">{r.items.map((i) => `${i.name} ×${i.baseQty}`).join(', ')}</span>, hideBelow: 'lg' },
    { key: 'mode', header: 'Refund via', cell: (r) => titleCase(r.refundMode), hideBelow: 'md' },
    { key: 'amt', header: 'Amount', cell: (r) => <span className="font-medium">{money(r.amount)}</span>, align: 'right', sort: (r) => r.amount },
    { key: 'st', header: 'Status', cell: (r) => ReturnStatusBadge(r.status) },
  ];

  return (
    <div className="space-y-4">
      <PageHeader title="Returns & refunds" description="Customer returns against original invoices, with approval and stock inspection." actions={<Button variant="primary" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setNewOpen(true)}>New return</Button>} />
      <StatStrip loading={loading} items={[
        { label: 'Pending approval', value: returns.filter((r) => r.status === 'pending').length, tone: 'warning' },
        { label: 'Approved', value: returns.filter((r) => r.status === 'approved').length },
        { label: 'Rejected', value: returns.filter((r) => r.status === 'rejected').length },
        { label: 'Refunded', value: money(returns.filter((r) => r.status === 'approved').reduce((a, r) => a + r.amount, 0)) },
        { label: 'Restocked units', value: returns.filter((r) => r.status === 'approved').flatMap((r) => r.items).filter((i) => i.condition === 'resellable').reduce((a, i) => a + i.baseQty, 0) },
        { label: 'Damaged / expired', value: returns.filter((r) => r.status === 'approved').flatMap((r) => r.items).filter((i) => i.condition !== 'resellable').reduce((a, i) => a + i.baseQty, 0) },
      ]} />
      <Panel>
        <div className="border-b border-line px-3 py-2">
          <Tabs value={tab} onChange={setTab} tabs={(['pending', 'approved', 'rejected', 'all'] as Tab[]).map((t) => ({ value: t, label: titleCase(t), count: t === 'all' ? returns.length : returns.filter((r) => r.status === t).length }))} />
        </div>
        <Toolbar><SearchInput value={q} onChange={setQ} placeholder="Return, invoice or customer…" /></Toolbar>
        <DataTable columns={cols} rows={rows} rowKey={(r) => r.id} loading={loading} onRowClick={(r) => setViewId(r.id)} defaultSort={{ key: 'no', dir: 'desc' }} empty={{ title: 'No returns here', icon: <Undo2 className="h-5 w-5" /> }} />
      </Panel>

      <Drawer open={!!view} onClose={() => setViewId(null)} size="lg" title={view ? `${view.returnNo} · ${money(view.amount)}` : ''} description={view ? `Against ${view.invoiceNo} · ${view.customerName}` : ''}>
        {view && (
          <div className="space-y-5">
            <DescList cols={3} items={[
              { label: 'Status', value: ReturnStatusBadge(view.status) },
              { label: 'Type', value: titleCase(view.type) },
              { label: 'Refund via', value: titleCase(view.refundMode) },
              { label: 'Raised by', value: view.createdBy },
              { label: 'Raised on', value: fmtDateTime(view.createdAt) },
              { label: 'Invoice date', value: fmtDate(sales.find((s) => s.id === view.saleId)?.date) },
              { label: 'Reason', value: view.reason },
            ]} />
            <div className="overflow-x-auto rounded-md border border-line">
              <table className="w-full min-w-[480px] text-[13px]">
                <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500"><tr><th className="px-3 py-2 text-left">Item</th><th className="px-3 py-2 text-right">Qty</th><th className="w-52 px-3 py-2 text-left">Inspection</th><th className="px-3 py-2 text-right">Refund</th></tr></thead>
                <tbody>
                  {view.items.map((i, k) => (
                    <tr key={k} className="border-t border-line">
                      <td className="px-3 py-2"><span className="block max-w-[220px] truncate font-medium">{i.name}</span></td>
                      <td className="px-3 py-2 text-right tabular">{i.baseQty}</td>
                      <td className="px-3 py-2">
                        {view.status === 'pending' && can('returns.approve') ? (
                          <Select value={inspect[k] ?? i.condition} onChange={(e) => setInspect(inspect.map((c, j) => (j === k ? (e.target.value as ItemCondition) : c)))} aria-label="Inspection result"><option value="resellable">Resellable · restock</option><option value="damaged">Damaged · discard</option><option value="expired">Expired · discard</option></Select>
                        ) : (
                          <Badge tone={i.condition === 'resellable' ? 'success' : 'danger'}>{titleCase(i.condition)}</Badge>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right tabular">{money(i.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {view.status !== 'pending' ? (
              <Alert tone={view.status === 'approved' ? 'success' : 'danger'} title={`${titleCase(view.status)} by ${view.decidedBy}`}>{fmtDateTime(view.decidedAt)}{view.decisionNote ? ` — ${view.decisionNote}` : ''}</Alert>
            ) : can('returns.approve') ? (
              <div className="space-y-2 rounded-md border border-line p-3">
                <div className="text-[13px] font-medium">Approval & stock inspection</div>
                <Field label="Note"><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Required when rejecting" /></Field>
                <div className="flex justify-end gap-2">
                  <Button variant="danger" icon={<X className="h-3.5 w-3.5" />} loading={busy === 'r'} disabled={!!busy} onClick={() => decide(false)}>Reject</Button>
                  <Button variant="primary" icon={<Check className="h-3.5 w-3.5" />} loading={busy === 'a'} disabled={!!busy} onClick={() => decide(true)}>Approve & refund {money(view.amount)}</Button>
                </div>
              </div>
            ) : (
              <Alert tone="info">Awaiting approval from a pharmacist or admin.</Alert>
            )}
          </div>
        )}
      </Drawer>
      <NewReturnModal open={newOpen} initialInvoice={initialInvoice} onClose={() => { setNewOpen(false); if (initialInvoice) setParams({}, { replace: true }); }} />
    </div>
  );
}
