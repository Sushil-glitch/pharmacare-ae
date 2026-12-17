import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Building2, IndianRupee, Pencil, Plus, Trash2 } from 'lucide-react';
import type { Supplier } from '@/types';
import { useDb } from '@/store/db';
import { usePageLoad } from '@/hooks';
import { Badge, Button, Cell, DataTable, DescList, Drawer, Field, Input, Modal, PageHeader, Panel, SearchInput, Select, Switch, Tabs, Textarea, Toolbar, type Column } from '@/components/ui';
import { PaymentBadge } from '@/components/common/status';
import { SupplierPayModal } from '@/features/suppliers/PayModal';
import { supplierService } from '@/services';
import { errorMessage } from '@/services/client';
import { confirmDialog, toast } from '@/store/ui';
import { fmtDate, money, round2, titleCase } from '@/utils/format';
import { daysUntil } from '@/utils/date';

const schema = z.object({
  name: z.string().trim().min(3, 'Name is required'),
  contactPerson: z.string().trim().min(2, 'Contact person is required'),
  phone: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile'),
  email: z.string().trim().email('Invalid email'),
  gstin: z.string().trim().toUpperCase().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'Invalid GSTIN format'),
  drugLicence: z.string().trim().min(5, 'Drug licence no. is required'),
  address: z.string().trim().min(5, 'Address is required'),
  paymentTermsDays: z.number({ error: 'Required' }).int().min(0).max(180),
  active: z.boolean(),
});
type F = z.infer<typeof schema>;

function SupplierForm({ open, onClose, sup }: { open: boolean; onClose: () => void; sup: Supplier | null }) {
  const { register, handleSubmit, reset, watch, setValue, formState: { errors, isSubmitting } } = useForm<F>({ resolver: zodResolver(schema) });
  useEffect(() => {
    if (open) reset(sup ?? { name: '', contactPerson: '', phone: '', email: '', gstin: '', drugLicence: '', address: '', paymentTermsDays: 30, active: true });
  }, [open, sup, reset]);
  const submit = async (v: F) => {
    try {
      await supplierService.save({ ...v, id: sup?.id });
      toast.success(sup ? 'Supplier updated' : 'Supplier added', v.name);
      onClose();
    } catch (e) {
      toast.error('Could not save supplier', errorMessage(e));
    }
  };
  return (
    <Modal open={open} onClose={onClose} size="lg" title={sup ? 'Edit supplier' : 'New supplier'} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={isSubmitting} onClick={handleSubmit(submit)}>Save supplier</Button></>}>
      <form noValidate onSubmit={handleSubmit(submit)} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Business name" required error={errors.name?.message} className="sm:col-span-2"><Input invalid={!!errors.name} {...register('name')} /></Field>
        <Field label="Contact person" required error={errors.contactPerson?.message}><Input invalid={!!errors.contactPerson} {...register('contactPerson')} /></Field>
        <Field label="Mobile" required error={errors.phone?.message}><Input maxLength={10} inputMode="numeric" invalid={!!errors.phone} {...register('phone')} /></Field>
        <Field label="Email" required error={errors.email?.message}><Input type="email" invalid={!!errors.email} {...register('email')} /></Field>
        <Field label="GSTIN" required error={errors.gstin?.message}><Input className="uppercase" maxLength={15} invalid={!!errors.gstin} {...register('gstin')} /></Field>
        <Field label="Drug licence no." required error={errors.drugLicence?.message}><Input invalid={!!errors.drugLicence} {...register('drugLicence')} /></Field>
        <Field label="Payment terms (days)" error={errors.paymentTermsDays?.message}><Input type="number" min={0} invalid={!!errors.paymentTermsDays} {...register('paymentTermsDays', { valueAsNumber: true })} /></Field>
        <Field label="Address" required error={errors.address?.message} className="sm:col-span-2"><Textarea rows={2} invalid={!!errors.address} {...register('address')} /></Field>
        <div className="rounded-md border border-line px-3 py-2.5 sm:col-span-2"><Switch checked={watch('active')} onChange={(v) => setValue('active', v)} label="Active supplier" description="Inactive suppliers can't be selected on new purchases." /></div>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

export default function Suppliers() {
  const loading = usePageLoad();
  const { suppliers, purchases, supplierPayments, supplierReturns, medicines } = useDb();
  const medMap = useMemo(() => new Map(medicines.map((m) => [m.id, m])), [medicines]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('active');
  const [formOpen, setFormOpen] = useState(false);
  const [edit, setEdit] = useState<Supplier | null>(null);
  const [viewId, setViewId] = useState<string | null>(null);
  const [tab, setTab] = useState<'purchases' | 'payments' | 'returns'>('purchases');
  const [payOpen, setPayOpen] = useState(false);

  const stats = useMemo(() => {
    const m = new Map<string, { total: number; due: number; overdue: number; count: number }>();
    purchases.forEach((p) => {
      const s = m.get(p.supplierId) ?? { total: 0, due: 0, overdue: 0, count: 0 };
      const sup = suppliers.find((x) => x.id === p.supplierId);
      s.total += p.total;
      s.count++;
      s.due = round2(s.due + p.total - p.paid);
      if (p.total > p.paid && sup && daysUntil(p.invoiceDate) + sup.paymentTermsDays < 0) s.overdue = round2(s.overdue + p.total - p.paid);
      m.set(p.supplierId, s);
    });
    return m;
  }, [purchases, suppliers]);

  const rows = suppliers.filter((s) => (!q || [s.name, s.contactPerson, s.phone, s.gstin].some((x) => x.toLowerCase().includes(q.toLowerCase()))) && (!status || (status === 'active' ? s.active : !s.active)));
  const view = suppliers.find((s) => s.id === viewId);
  const vStats = view ? stats.get(view.id) : undefined;

  const del = async (s: Supplier) => {
    if (!(await confirmDialog({ title: `Delete ${s.name}?`, message: 'Suppliers with purchase history can only be deactivated.', confirmLabel: 'Delete', tone: 'danger' }))) return;
    try { await supplierService.remove(s.id); toast.success('Supplier deleted'); } catch (e) { toast.error('Cannot delete', errorMessage(e)); }
  };

  const cols: Column<Supplier>[] = [
    { key: 'name', header: 'Supplier', cell: (s) => <Cell title={s.name} sub={s.address} />, sort: (s) => s.name },
    { key: 'contact', header: 'Contact', cell: (s) => <Cell title={<span className="font-normal">{s.contactPerson}</span>} sub={s.phone} />, hideBelow: 'md' },
    { key: 'gst', header: 'GSTIN', cell: (s) => <span className="font-mono text-xs">{s.gstin}</span>, hideBelow: 'lg' },
    { key: 'terms', header: 'Terms', cell: (s) => `${s.paymentTermsDays} days`, hideBelow: 'lg' },
    { key: 'purch', header: 'Purchases', cell: (s) => money(stats.get(s.id)?.total ?? 0), align: 'right', sort: (s) => stats.get(s.id)?.total ?? 0, hideBelow: 'sm' },
    { key: 'due', header: 'Outstanding', cell: (s) => { const st = stats.get(s.id); return st?.due ? <div className="text-right"><div className="font-medium text-red-600">{money(st.due)}</div>{st.overdue > 0 && <div className="text-[11px] text-red-500">{money(st.overdue)} overdue</div>}</div> : '—'; }, align: 'right', sort: (s) => stats.get(s.id)?.due ?? 0 },
    { key: 'st', header: '', cell: (s) => !s.active && <Badge>Inactive</Badge>, hideBelow: 'md' },
    { key: 'act', header: '', align: 'right', cell: (s) => (
      <div className="flex justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
        <Button iconOnly size="xs" variant="ghost" aria-label="Edit" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => { setEdit(s); setFormOpen(true); }} />
        <Button iconOnly size="xs" variant="ghost" aria-label="Delete" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => del(s)} />
      </div>
    ) },
  ];

  return (
    <div className="space-y-4">
      <PageHeader title="Suppliers" description="Distributors, outstanding balances, payments and returns." actions={<Button variant="primary" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => { setEdit(null); setFormOpen(true); }}>Add supplier</Button>} />
      <Panel>
        <Toolbar>
          <SearchInput value={q} onChange={setQ} placeholder="Name, contact, GSTIN…" />
          <Select className="w-32" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="active">Active</option><option value="inactive">Inactive</option><option value="">All</option></Select>
        </Toolbar>
        <DataTable columns={cols} rows={rows} rowKey={(s) => s.id} loading={loading} onRowClick={(s) => { setViewId(s.id); setTab('purchases'); }} empty={{ title: 'No suppliers found', icon: <Building2 className="h-5 w-5" /> }} />
      </Panel>

      <Drawer
        open={!!view}
        onClose={() => setViewId(null)}
        size="lg"
        title={view?.name ?? ''}
        description={view ? `${view.contactPerson} · ${view.phone}` : ''}
        footer={view && <><Button icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => { setEdit(view); setFormOpen(true); }}>Edit</Button>{(vStats?.due ?? 0) > 0 && <Button variant="primary" icon={<IndianRupee className="h-3.5 w-3.5" />} onClick={() => setPayOpen(true)}>Record payment</Button>}</>}
      >
        {view && (
          <div className="space-y-5">
            <div className="grid grid-cols-3 gap-2">
              {[['Total purchases', money(vStats?.total ?? 0)], ['Outstanding', money(vStats?.due ?? 0)], ['Overdue', money(vStats?.overdue ?? 0)]].map(([k, v]) => (
                <div key={k} className="min-w-0 rounded-md border border-line px-3 py-2"><div className="truncate text-[11px] text-slate-500">{k}</div><div className="truncate text-[15px] font-semibold tabular">{v}</div></div>
              ))}
            </div>
            <DescList items={[{ label: 'Email', value: view.email }, { label: 'GSTIN', value: view.gstin }, { label: 'Drug licence', value: view.drugLicence }, { label: 'Payment terms', value: `${view.paymentTermsDays} days` }, { label: 'Address', value: view.address }]} />
            <Tabs value={tab} onChange={setTab} tabs={[{ value: 'purchases', label: 'Purchases', count: purchases.filter((p) => p.supplierId === view.id).length }, { value: 'payments', label: 'Payments' }, { value: 'returns', label: 'Returns', count: supplierReturns.filter((r) => r.supplierId === view.id).length }]} />
            <div className="rounded-md border border-line">
              {tab === 'purchases' && (
                <DataTable dense pageSize={8} rows={purchases.filter((p) => p.supplierId === view.id)} rowKey={(p) => p.id} columns={[
                  { key: 'i', header: 'Invoice', cell: (p) => <Cell title={p.invoiceNo} sub={fmtDate(p.invoiceDate)} /> },
                  { key: 't', header: 'Total', cell: (p) => money(p.total), align: 'right' },
                  { key: 'b', header: 'Balance', cell: (p) => money(p.total - p.paid), align: 'right' },
                  { key: 's', header: 'Status', cell: (p) => PaymentBadge(p.paymentStatus) },
                ]} empty={{ title: 'No purchases yet' }} />
              )}
              {tab === 'payments' && (
                <DataTable dense pageSize={8} rows={supplierPayments.filter((p) => p.supplierId === view.id)} rowKey={(p) => p.id} columns={[
                  { key: 'd', header: 'Date', cell: (p) => fmtDate(p.date) },
                  { key: 'm', header: 'Mode', cell: (p) => <span className="uppercase text-xs">{p.mode}</span> },
                  { key: 'r', header: 'Reference', cell: (p) => p.reference ?? '—' },
                  { key: 'a', header: 'Amount', cell: (p) => money(p.amount), align: 'right' },
                ]} empty={{ title: 'No payments recorded' }} />
              )}
              {tab === 'returns' && (
                <DataTable dense pageSize={8} rows={supplierReturns.filter((r) => r.supplierId === view.id)} rowKey={(r) => r.id} columns={[
                  { key: 'n', header: 'Return', cell: (r) => <Cell title={r.returnNo} sub={`${fmtDate(r.date)} · ${titleCase(r.reason)}`} /> },
                  { key: 'i', header: 'Items', cell: (r) => <span className="block max-w-[200px] truncate">{r.items.map((i) => medMap.get(i.medicineId)?.name).join(', ')}</span> },
                  { key: 'a', header: 'Value', cell: (r) => money(r.total), align: 'right' },
                  { key: 's', header: 'Status', cell: (r) => r.status === 'credited' ? <Badge tone="success" dot>Credited</Badge> : <Button size="xs" onClick={async () => { await supplierService.markCredited(r.id); toast.success('Marked as credited', r.returnNo); }}>Mark credited</Button> },
                ]} empty={{ title: 'No returns', description: 'Create supplier returns from Expiry management.' }} />
              )}
            </div>
          </div>
        )}
      </Drawer>
      <SupplierForm open={formOpen} onClose={() => setFormOpen(false)} sup={edit} />
      {view && <SupplierPayModal open={payOpen} onClose={() => setPayOpen(false)} supplierId={view.id} due={vStats?.due ?? 0} title={`${view.name} · applied to oldest invoices first`} />}
    </div>
  );
}
