import { useEffect, useMemo, useState } from 'react';
import { IndianRupee, Pencil, Plus, Trash2, Users } from 'lucide-react';
import type { Customer, Sale } from '@/types';
import { useDb } from '@/store/db';
import { usePageLoad } from '@/hooks';
import { Alert, Button, Cell, DataTable, DescList, Drawer, Field, Input, Modal, PageHeader, Panel, SearchInput, Select, StatStrip, Toolbar, type Column } from '@/components/ui';
import { SaleStatusBadge } from '@/components/common/status';
import { CustomerForm } from '@/features/customers/CustomerForm';
import { InvoiceModal } from '@/features/invoice/InvoiceModal';
import { customerService } from '@/services';
import { errorMessage } from '@/services/client';
import { confirmDialog, toast } from '@/store/ui';
import { fmtDate, fmtDateTime, money } from '@/utils/format';
import { cn } from '@/utils/cn';

function ReceiveModal({ customer, onClose }: { customer: Customer | null; onClose: () => void }) {
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<'cash' | 'upi' | 'card'>('cash');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (customer) { setAmount(String(customer.creditBalance)); setErr(''); } }, [customer]);
  const submit = async () => {
    if (!customer) return;
    const n = Number(amount);
    if (!n || n <= 0) return setErr('Enter a valid amount');
    setBusy(true);
    try { await customerService.receivePayment({ customerId: customer.id, amount: n, mode }); toast.success('Payment received', `${money(n)} from ${customer.name}`); onClose(); }
    catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Modal open={!!customer} onClose={onClose} size="sm" title="Receive credit payment" description={customer?.name} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={submit}>Receive</Button></>}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="flex justify-between rounded-md bg-slate-50 px-3 py-2 text-xs"><span className="text-slate-500">Balance due</span><b className="tabular">{money(customer?.creditBalance ?? 0)}</b></div>
        <Field label="Amount (₹)"><Input type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label="Mode"><Select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}><option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option></Select></Field>
        {err && <Alert tone="danger">{err}</Alert>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

export default function Customers() {
  const loading = usePageLoad();
  const { customers, sales, customerPayments } = useDb();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [edit, setEdit] = useState<Customer | null>(null);
  const [viewId, setViewId] = useState<string | null>(null);
  const [receive, setReceive] = useState<Customer | null>(null);
  const [invoice, setInvoice] = useState<Sale | null>(null);

  const stats = useMemo(() => {
    const m = new Map<string, { spent: number; bills: number; last?: string }>();
    sales.forEach((s) => {
      if (!s.customerId) return;
      const r = m.get(s.customerId) ?? { spent: 0, bills: 0 };
      r.spent += s.total;
      r.bills++;
      if (!r.last || s.date > r.last) r.last = s.date;
      m.set(s.customerId, r);
    });
    return m;
  }, [sales]);
  const rows = customers.filter((c) => (!q || c.name.toLowerCase().includes(q.toLowerCase()) || c.phone.includes(q)) && (!filter || (filter === 'credit' ? c.creditBalance > 0 : c.creditLimit > 0)));
  const view = customers.find((c) => c.id === viewId);
  const vSales = view ? sales.filter((s) => s.customerId === view.id) : [];

  const del = async (c: Customer) => {
    if (!(await confirmDialog({ title: `Delete ${c.name}?`, message: 'Customers with purchase history or dues cannot be deleted.', confirmLabel: 'Delete', tone: 'danger' }))) return;
    try { await customerService.remove(c.id); toast.success('Customer deleted'); setViewId(null); } catch (e) { toast.error('Cannot delete', errorMessage(e)); }
  };

  const cols: Column<Customer>[] = [
    { key: 'name', header: 'Customer', cell: (c) => <Cell title={c.name} sub={c.phone} />, sort: (c) => c.name },
    { key: 'email', header: 'Email', cell: (c) => <span className="block max-w-[200px] truncate text-slate-600">{c.email ?? '—'}</span>, hideBelow: 'lg' },
    { key: 'bills', header: 'Bills', cell: (c) => stats.get(c.id)?.bills ?? 0, align: 'right', sort: (c) => stats.get(c.id)?.bills ?? 0, hideBelow: 'sm' },
    { key: 'spent', header: 'Lifetime value', cell: (c) => money(stats.get(c.id)?.spent ?? 0), align: 'right', sort: (c) => stats.get(c.id)?.spent ?? 0, hideBelow: 'md' },
    { key: 'last', header: 'Last visit', cell: (c) => fmtDate(stats.get(c.id)?.last), hideBelow: 'lg', sort: (c) => stats.get(c.id)?.last ?? '' },
    { key: 'limit', header: 'Credit limit', cell: (c) => (c.creditLimit ? money(c.creditLimit) : '—'), align: 'right', hideBelow: 'md' },
    { key: 'bal', header: 'Balance due', cell: (c) => <span className={cn(c.creditBalance > 0 && 'font-medium text-red-600')}>{c.creditBalance > 0 ? money(c.creditBalance) : '—'}</span>, align: 'right', sort: (c) => c.creditBalance },
    { key: 'act', header: '', align: 'right', cell: (c) => (
      <div className="flex justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
        {c.creditBalance > 0 && <Button iconOnly size="xs" variant="ghost" aria-label="Receive payment" title="Receive payment" icon={<IndianRupee className="h-3.5 w-3.5" />} onClick={() => setReceive(c)} />}
        <Button iconOnly size="xs" variant="ghost" aria-label="Edit" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => { setEdit(c); setFormOpen(true); }} />
        <Button iconOnly size="xs" variant="ghost" aria-label="Delete" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => del(c)} />
      </div>
    ) },
  ];

  return (
    <div className="space-y-4">
      <PageHeader title="Customers" description="Profiles, purchase history and credit accounts." actions={<Button variant="primary" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => { setEdit(null); setFormOpen(true); }}>Add customer</Button>} />
      <StatStrip loading={loading} items={[
        { label: 'Customers', value: customers.length },
        { label: 'Credit accounts', value: customers.filter((c) => c.creditLimit > 0).length },
        { label: 'Total receivable', value: money(customers.reduce((a, c) => a + c.creditBalance, 0)), tone: 'warning' },
        { label: 'Repeat customers', value: [...stats.values()].filter((s) => s.bills > 1).length },
        { label: 'Registered sales', value: money([...stats.values()].reduce((a, s) => a + s.spent, 0)) },
        { label: 'Walk-in bills', value: sales.filter((s) => !s.customerId).length },
      ]} />
      <Panel>
        <Toolbar>
          <SearchInput value={q} onChange={setQ} placeholder="Name or mobile…" />
          <Select className="w-44" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter"><option value="">All customers</option><option value="credit">With balance due</option><option value="limit">Credit enabled</option></Select>
        </Toolbar>
        <DataTable columns={cols} rows={rows} rowKey={(c) => c.id} loading={loading} onRowClick={(c) => setViewId(c.id)} empty={{ title: 'No customers found', icon: <Users className="h-5 w-5" /> }} />
      </Panel>

      <Drawer open={!!view} onClose={() => setViewId(null)} size="lg" title={view?.name ?? ''} description={view?.phone}
        footer={view && <><Button icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => { setEdit(view); setFormOpen(true); }}>Edit</Button>{view.creditBalance > 0 && <Button variant="primary" icon={<IndianRupee className="h-3.5 w-3.5" />} onClick={() => setReceive(view)}>Receive payment</Button>}</>}>
        {view && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[['Bills', String(vSales.length)], ['Lifetime value', money(vSales.reduce((a, s) => a + s.total, 0))], ['Credit limit', money(view.creditLimit)], ['Balance due', money(view.creditBalance)]].map(([k, v]) => (
                <div key={k} className="min-w-0 rounded-md border border-line px-3 py-2"><div className="truncate text-[11px] text-slate-500">{k}</div><div className="truncate text-[15px] font-semibold tabular">{v}</div></div>
              ))}
            </div>
            <DescList items={[{ label: 'Email', value: view.email }, { label: 'Customer since', value: fmtDate(view.createdAt) }, { label: 'Address', value: view.address }]} />
            <div>
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Purchase history</div>
              <div className="rounded-md border border-line">
                <DataTable dense pageSize={8} rows={vSales} rowKey={(s) => s.id} onRowClick={setInvoice} columns={[
                  { key: 'i', header: 'Invoice', cell: (s) => <Cell title={s.invoiceNo} sub={fmtDateTime(s.date)} /> },
                  { key: 'n', header: 'Items', cell: (s) => <span className="block max-w-[220px] truncate text-slate-600">{s.items.map((i) => i.name).join(', ')}</span>, hideBelow: 'sm' },
                  { key: 's', header: 'Status', cell: (s) => SaleStatusBadge(s.status) },
                  { key: 't', header: 'Amount', cell: (s) => money(s.total), align: 'right' },
                ]} empty={{ title: 'No purchases yet' }} />
              </div>
            </div>
            {customerPayments.some((p) => p.customerId === view.id) && (
              <div>
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Credit payments received</div>
                <ul className="divide-y divide-line rounded-md border border-line">
                  {customerPayments.filter((p) => p.customerId === view.id).map((p) => <li key={p.id} className="flex justify-between gap-3 px-3 py-2 text-[13px]"><span>{fmtDateTime(p.date)} · {p.mode.toUpperCase()}</span><span className="font-medium tabular">{money(p.amount)}</span></li>)}
                </ul>
              </div>
            )}
          </div>
        )}
      </Drawer>
      <CustomerForm open={formOpen} onClose={() => setFormOpen(false)} customer={edit} />
      <ReceiveModal customer={receive} onClose={() => setReceive(null)} />
      <InvoiceModal sale={invoice} onClose={() => setInvoice(null)} />
    </div>
  );
}
