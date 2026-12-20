import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Download, Pencil, Plus, Tags, Trash2, Wallet, X } from 'lucide-react';
import type { Expense } from '@/types';
import { useDb } from '@/store/db';
import { usePageLoad, usePermissions } from '@/hooks';
import { Badge, Button, Cell, DataTable, Field, Input, Modal, PageHeader, Panel, SearchInput, Select, Toolbar, type Column } from '@/components/ui';
import { DateRange, rangePreset, type Range } from '@/components/common/DateRange';
import { SERIES } from '@/components/common/chart';
import { expenseService, settingsService } from '@/services';
import { errorMessage } from '@/services/client';
import { confirmDialog, toast } from '@/store/ui';
import { fmtDate, money } from '@/utils/format';
import { inRange, today } from '@/utils/date';
import { downloadCSV } from '@/utils/csv';

const schema = z.object({
  category: z.string().min(1, 'Select a category'),
  description: z.string().trim().min(3, 'Description is required'),
  amount: z.number({ error: 'Enter amount' }).positive('Must be greater than zero').max(10000000),
  mode: z.enum(['cash', 'upi', 'card', 'bank']),
  paidTo: z.string().trim().min(2, 'Payee is required'),
  date: z.string().min(1, 'Required').refine((d) => d <= today(), 'Cannot be in the future'),
  reference: z.string().optional(),
});
type F = z.infer<typeof schema>;

function ExpenseForm({ open, onClose, exp }: { open: boolean; onClose: () => void; exp: Expense | null }) {
  const cats = useDb((s) => s.settings.expenseCategories);
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<F>({ resolver: zodResolver(schema) });
  useEffect(() => { if (open) reset(exp ? { ...exp, reference: exp.reference ?? '' } : { category: '', description: '', amount: undefined as unknown as number, mode: 'cash', paidTo: '', date: today(), reference: '' }); }, [open, exp, reset]);
  const submit = async (v: F) => {
    try { await expenseService.save({ ...v, reference: v.reference || undefined, id: exp?.id }); toast.success(exp ? 'Expense updated' : 'Expense recorded', money(v.amount)); onClose(); }
    catch (e) { toast.error('Could not save', errorMessage(e)); }
  };
  return (
    <Modal open={open} onClose={onClose} title={exp ? 'Edit expense' : 'Record expense'} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={isSubmitting} onClick={handleSubmit(submit)}>Save expense</Button></>}>
      <form noValidate onSubmit={handleSubmit(submit)} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Category" required error={errors.category?.message}><Select invalid={!!errors.category} {...register('category')}><option value="">Select…</option>{cats.map((c) => <option key={c}>{c}</option>)}</Select></Field>
        <Field label="Amount (₹)" required error={errors.amount?.message}><Input type="number" step="0.01" min={0} invalid={!!errors.amount} {...register('amount', { valueAsNumber: true })} /></Field>
        <Field label="Description" required error={errors.description?.message} className="sm:col-span-2"><Input invalid={!!errors.description} {...register('description')} /></Field>
        <Field label="Paid to" required error={errors.paidTo?.message}><Input invalid={!!errors.paidTo} {...register('paidTo')} /></Field>
        <Field label="Date" required error={errors.date?.message}><Input type="date" max={today()} invalid={!!errors.date} {...register('date')} /></Field>
        <Field label="Payment mode"><Select {...register('mode')}><option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option><option value="bank">Bank transfer</option></Select></Field>
        <Field label="Reference"><Input placeholder="Bill / UTR no." {...register('reference')} /></Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function CategoriesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const cats = useDb((s) => s.settings.expenseCategories);
  const expenses = useDb((s) => s.expenses);
  const [name, setName] = useState('');
  const save = async (next: string[], msg: string) => { try { await settingsService.update({ expenseCategories: next }, 'expense categories'); toast.success(msg); } catch (e) { toast.error('Failed', errorMessage(e)); } };
  const add = () => {
    const n = name.trim();
    if (n.length < 2) return toast.error('Enter a category name');
    if (cats.some((c) => c.toLowerCase() === n.toLowerCase())) return toast.error('Category already exists');
    save([...cats, n], 'Category added');
    setName('');
  };
  return (
    <Modal open={open} onClose={onClose} size="sm" title="Expense categories" footer={<Button onClick={onClose}>Done</Button>}>
      <form className="mb-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <Input className="flex-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="New category" />
        <Button type="submit" variant="primary">Add</Button>
      </form>
      <ul className="divide-y divide-line rounded-md border border-line">
        {cats.map((c) => {
          const used = expenses.some((e) => e.category === c);
          return (
            <li key={c} className="flex items-center justify-between gap-2 px-3 py-2 text-[13px]">
              <span className="truncate">{c}</span>
              {used ? <Badge>In use</Badge> : <button aria-label={`Remove ${c}`} className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-red-600" onClick={() => save(cats.filter((x) => x !== c), 'Category removed')}><X className="h-3.5 w-3.5" /></button>}
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}

export default function Expenses() {
  const loading = usePageLoad();
  const { can } = usePermissions();
  const expenses = useDb((s) => s.expenses);
  const cats = useDb((s) => s.settings.expenseCategories);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [range, setRange] = useState<Range>(rangePreset('90d'));
  const [formOpen, setFormOpen] = useState(false);
  const [catOpen, setCatOpen] = useState(false);
  const [edit, setEdit] = useState<Expense | null>(null);

  const rows = useMemo(() => expenses.filter((e) => (!cat || e.category === cat) && inRange(e.date, range.from, range.to) && (!q || [e.description, e.paidTo, e.reference ?? ''].some((x) => x.toLowerCase().includes(q.toLowerCase())))), [expenses, cat, range, q]);
  const total = rows.reduce((a, e) => a + e.amount, 0);
  const byCat = useMemo(() => {
    const m = new Map<string, number>();
    rows.forEach((e) => m.set(e.category, (m.get(e.category) ?? 0) + e.amount));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [rows]);

  const del = async (e: Expense) => {
    if (!(await confirmDialog({ title: 'Delete expense?', message: `${e.description} — ${money(e.amount)}`, confirmLabel: 'Delete', tone: 'danger' }))) return;
    try { await expenseService.remove(e.id); toast.success('Expense deleted'); } catch (err) { toast.error('Failed', errorMessage(err)); }
  };

  const cols: Column<Expense>[] = [
    { key: 'date', header: 'Date', cell: (e) => <span className="whitespace-nowrap">{fmtDate(e.date)}</span>, sort: (e) => e.date },
    { key: 'desc', header: 'Description', cell: (e) => <Cell title={e.description} sub={e.paidTo} /> },
    { key: 'cat', header: 'Category', cell: (e) => <Badge>{e.category}</Badge>, hideBelow: 'sm' },
    { key: 'mode', header: 'Mode', cell: (e) => <span className="text-xs uppercase text-slate-600">{e.mode}</span>, hideBelow: 'md' },
    { key: 'by', header: 'Recorded by', cell: (e) => <span className="block max-w-[140px] truncate">{e.createdBy}</span>, hideBelow: 'lg' },
    { key: 'amt', header: 'Amount', cell: (e) => <span className="font-medium">{money(e.amount)}</span>, align: 'right', sort: (e) => e.amount },
    { key: 'act', header: '', align: 'right', cell: (e) => (
      <div className="flex justify-end gap-0.5" onClick={(ev) => ev.stopPropagation()}>
        <Button iconOnly size="xs" variant="ghost" aria-label="Edit" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => { setEdit(e); setFormOpen(true); }} />
        <Button iconOnly size="xs" variant="ghost" aria-label="Delete" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => del(e)} />
      </div>
    ) },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Expenses"
        description="Operating costs by category. Included in the net profit view in Reports."
        actions={
          <>
            {can('settings') && <Button icon={<Tags className="h-3.5 w-3.5" />} onClick={() => setCatOpen(true)}>Categories</Button>}
            <Button icon={<Download className="h-3.5 w-3.5" />} onClick={() => downloadCSV('expenses', rows.map((e) => ({ Date: e.date, Category: e.category, Description: e.description, PaidTo: e.paidTo, Mode: e.mode, Reference: e.reference ?? '', Amount: e.amount })))}>Export</Button>
            <Button variant="primary" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => { setEdit(null); setFormOpen(true); }}>Record expense</Button>
          </>
        }
      />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_320px]">
        <Panel>
          <Toolbar>
            <SearchInput value={q} onChange={setQ} placeholder="Description, payee…" />
            <Select className="w-44" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category"><option value="">All categories</option>{cats.map((c) => <option key={c}>{c}</option>)}</Select>
            <DateRange value={range} onChange={setRange} />
          </Toolbar>
          <DataTable columns={cols} rows={rows} rowKey={(e) => e.id} loading={loading} onRowClick={(e) => { setEdit(e); setFormOpen(true); }} defaultSort={{ key: 'date', dir: 'desc' }} empty={{ title: 'No expenses in this period', icon: <Wallet className="h-5 w-5" /> }} />
        </Panel>
        <Panel title="By category" description={`Total ${money(total)}`} className="self-start">
          {byCat.length === 0 ? <p className="px-4 py-6 text-center text-xs text-slate-500">No data</p> : (
            <ul className="space-y-3 p-4">
              {byCat.map(([c, v]) => (
                <li key={c}>
                  <div className="mb-1 flex justify-between gap-2 text-xs"><span className="truncate text-slate-600">{c}</span><span className="shrink-0 font-medium tabular">{money(v)}</span></div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${(v / byCat[0][1]) * 100}%`, background: SERIES[0] }} /></div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <ExpenseForm open={formOpen} onClose={() => setFormOpen(false)} exp={edit} />
      <CategoriesModal open={catOpen} onClose={() => setCatOpen(false)} />
    </div>
  );
}
