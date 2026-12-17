import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Download, Pencil, Pill, Plus, Trash2, Upload } from 'lucide-react';
import { BulkImportModal } from '@/features/medicines/BulkImportModal';
import type { Medicine } from '@/types';
import { useDb } from '@/store/db';
import { usePageLoad } from '@/hooks';
import { Badge, Button, Cell, DataTable, Drawer, Field, Input, PageHeader, Panel, SearchInput, Select, Switch, Toolbar, type Column } from '@/components/ui';
import { ScheduleBadge } from '@/components/common/status';
import { medicineService } from '@/services';
import { errorMessage } from '@/services/client';
import { confirmDialog, toast } from '@/store/ui';
import { formatQty, stockOf } from '@/utils/pharmacy';
import { money } from '@/utils/format';
import { downloadCSV } from '@/utils/csv';

const FORMS = ['Tablet', 'Capsule', 'Syrup', 'Injection', 'Ointment', 'Drops', 'Inhaler', 'Powder'] as const;
const CATEGORIES = ['Analgesic', 'Antibiotic', 'Antiallergic', 'Antidiabetic', 'Cardiac', 'Gastro', 'Hormonal', 'Neuro', 'Ophthalmic', 'Respiratory', 'Supplements', 'Topical'];

const num = (msg: string) => z.number({ error: msg });
const schema = z
  .object({
    name: z.string().trim().min(2, 'Brand name is required'),
    genericName: z.string().trim().min(2, 'Generic name is required'),
    manufacturer: z.string().trim().min(2, 'Manufacturer is required'),
    category: z.string().min(1, 'Select a category'),
    form: z.enum(FORMS),
    hsn: z.string().trim().regex(/^\d{4,8}$/, 'HSN must be 4–8 digits'),
    barcode: z.string().trim().regex(/^\d{8,14}$/, 'Barcode must be 8–14 digits'),
    mrp: num('Enter MRP').positive('MRP must be positive').max(100000),
    gstRate: z.union([z.literal(0), z.literal(5), z.literal(12), z.literal(18)]),
    unitsPerStrip: num('Required').int('Whole number').min(1).max(500),
    stripsPerBox: num('Required').int('Whole number').min(1).max(500),
    schedule: z.enum(['OTC', 'H', 'H1', 'X']),
    reorderLevel: num('Required').int().min(0),
    rack: z.string().trim().max(10).optional(),
    active: z.boolean(),
  });
type F = z.infer<typeof schema>;

function MedicineForm({ open, onClose, med }: { open: boolean; onClose: () => void; med: Medicine | null }) {
  const settings = useDb((s) => s.settings);
  const { register, handleSubmit, reset, watch, setValue, formState: { errors, isSubmitting } } = useForm<F>({ resolver: zodResolver(schema) });
  useEffect(() => {
    if (!open) return;
    reset(med ? { ...med, rack: med.rack ?? '' } : { name: '', genericName: '', manufacturer: '', category: '', form: 'Tablet', hsn: '30049099', barcode: `890${Date.now().toString().slice(-10)}`, mrp: undefined as unknown as number, gstRate: settings.tax.defaultGstRate, unitsPerStrip: 10, stripsPerBox: 10, schedule: 'OTC', reorderLevel: 100, rack: '', active: true });
  }, [open, med, reset, settings.tax.defaultGstRate]);
  const ups = watch('unitsPerStrip');
  const submit = async (v: F) => {
    try {
      await medicineService.save({ ...v, id: med?.id });
      toast.success(med ? 'Medicine updated' : 'Medicine added', v.name);
      onClose();
    } catch (e) {
      toast.error('Could not save', errorMessage(e));
    }
  };
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={med ? `Edit ${med.name}` : 'Add medicine'}
      description="Prices are per strip / pack and GST-inclusive."
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={isSubmitting} onClick={handleSubmit(submit)}>Save medicine</Button></>}
    >
      <form noValidate onSubmit={handleSubmit(submit)} className="space-y-5">
        <Section title="Identity">
          <Field label="Brand name" required error={errors.name?.message}><Input invalid={!!errors.name} {...register('name')} /></Field>
          <Field label="Generic / composition" required error={errors.genericName?.message}><Input invalid={!!errors.genericName} {...register('genericName')} /></Field>
          <Field label="Manufacturer" required error={errors.manufacturer?.message}><Input invalid={!!errors.manufacturer} {...register('manufacturer')} /></Field>
          <Field label="Category" required error={errors.category?.message}>
            <Select invalid={!!errors.category} {...register('category')}><option value="">Select…</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select>
          </Field>
          <Field label="Dosage form"><Select {...register('form')}>{FORMS.map((f) => <option key={f}>{f}</option>)}</Select></Field>
          <Field label="Prescription class" hint="H, H1 and X need a verified prescription">
            <Select {...register('schedule')}><option value="OTC">OTC (no prescription)</option><option value="H">Schedule H</option><option value="H1">Schedule H1</option><option value="X">Schedule X</option></Select>
          </Field>
        </Section>
        <Section title="Codes & tax">
          <Field label="HSN code" required error={errors.hsn?.message}><Input inputMode="numeric" invalid={!!errors.hsn} {...register('hsn')} /></Field>
          <Field label="Barcode (EAN)" required error={errors.barcode?.message}><Input inputMode="numeric" invalid={!!errors.barcode} {...register('barcode')} /></Field>
          <Field label="MRP per strip/pack (₹)" required error={errors.mrp?.message}><Input type="number" step="0.01" min={0} invalid={!!errors.mrp} {...register('mrp', { valueAsNumber: true })} /></Field>
          <Field label="GST rate"><Select value={String(watch('gstRate'))} onChange={(e) => setValue('gstRate', Number(e.target.value) as F['gstRate'])}>{[0, 5, 12, 18].map((r) => <option key={r} value={r}>{r}%</option>)}</Select></Field>
        </Section>
        <Section title="Pack & stock">
          <Field label="Units per strip" error={errors.unitsPerStrip?.message} hint="1 for bottles, tubes, vials"><Input type="number" min={1} invalid={!!errors.unitsPerStrip} {...register('unitsPerStrip', { valueAsNumber: true })} /></Field>
          <Field label="Strips per box" error={errors.stripsPerBox?.message}><Input type="number" min={1} invalid={!!errors.stripsPerBox} {...register('stripsPerBox', { valueAsNumber: true })} /></Field>
          <Field label={`Reorder level (${ups > 1 ? 'tablets' : 'units'})`} error={errors.reorderLevel?.message}><Input type="number" min={0} invalid={!!errors.reorderLevel} {...register('reorderLevel', { valueAsNumber: true })} /></Field>
          <Field label="Rack location"><Input placeholder="A-1" {...register('rack')} /></Field>
        </Section>
        <div className="rounded-md border border-line px-3 py-2.5">
          <Switch checked={watch('active')} onChange={(v) => setValue('active', v)} label="Active" description="Inactive medicines are hidden from POS and purchase search." />
        </div>
        <button type="submit" hidden />
      </form>
    </Drawer>
  );
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <fieldset>
    <legend className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{title}</legend>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{children}</div>
  </fieldset>
);

export default function Medicines() {
  const loading = usePageLoad();
  const medicines = useDb((s) => s.medicines);
  const batches = useDb((s) => s.batches);
  const settings = useDb((s) => s.settings);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [sched, setSched] = useState('');
  const [status, setStatus] = useState('active');
  const [edit, setEdit] = useState<Medicine | null>(null);
  const [open, setOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return medicines
      .filter((m) => (!t || [m.name, m.genericName, m.manufacturer, m.barcode, m.hsn].some((x) => x.toLowerCase().includes(t))) && (!cat || m.category === cat) && (!sched || (sched === 'rx' ? m.schedule !== 'OTC' : m.schedule === sched)) && (!status || (status === 'active' ? m.active : !m.active)))
      .map((m) => ({ m, stock: stockOf(m.id, batches, settings) }));
  }, [medicines, batches, settings, q, cat, sched, status]);
  const cats = useMemo(() => Array.from(new Set(medicines.map((m) => m.category))).sort(), [medicines]);

  const del = async (m: Medicine) => {
    if (!(await confirmDialog({ title: `Delete ${m.name}?`, message: 'This permanently removes the medicine. Medicines with stock history can only be deactivated.', confirmLabel: 'Delete', tone: 'danger' }))) return;
    try {
      await medicineService.remove(m.id);
      toast.success('Medicine deleted');
    } catch (e) {
      toast.error('Cannot delete', errorMessage(e));
    }
  };

  type Row = (typeof rows)[number];
  const cols: Column<Row>[] = [
    { key: 'name', header: 'Medicine', cell: ({ m }) => <Cell title={m.name} sub={m.genericName} />, sort: ({ m }) => m.name },
    { key: 'mfr', header: 'Manufacturer', cell: ({ m }) => <Cell title={<span className="font-normal">{m.manufacturer}</span>} sub={m.category} />, sort: ({ m }) => m.manufacturer, hideBelow: 'md' },
    { key: 'codes', header: 'HSN / Barcode', cell: ({ m }) => <Cell title={<span className="font-normal tabular">{m.hsn}</span>} sub={m.barcode} />, hideBelow: 'lg' },
    { key: 'pack', header: 'Pack', cell: ({ m }) => <span className="whitespace-nowrap text-slate-600">{m.unitsPerStrip > 1 ? `${m.unitsPerStrip}×${m.stripsPerBox}` : `${m.form} ×${m.stripsPerBox}`}</span>, hideBelow: 'lg' },
    { key: 'class', header: 'Class', cell: ({ m }) => <ScheduleBadge s={m.schedule} />, hideBelow: 'sm' },
    { key: 'gst', header: 'GST', cell: ({ m }) => `${m.gstRate}%`, align: 'right', hideBelow: 'md' },
    { key: 'mrp', header: 'MRP', cell: ({ m }) => money(m.mrp), align: 'right', sort: ({ m }) => m.mrp },
    { key: 'stock', header: 'Stock', cell: ({ m, stock }) => <span className={stock === 0 ? 'text-red-600' : stock <= m.reorderLevel ? 'text-amber-700' : ''}>{formatQty(m, stock)}</span>, align: 'right', sort: ({ stock }) => stock },
    { key: 'st', header: '', cell: ({ m }) => !m.active && <Badge>Inactive</Badge>, hideBelow: 'md' },
    {
      key: 'act', header: '', align: 'right', width: '80px',
      cell: ({ m }) => (
        <div className="flex justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
          <Button iconOnly size="xs" variant="ghost" aria-label="Edit" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => { setEdit(m); setOpen(true); }} />
          <Button iconOnly size="xs" variant="ghost" aria-label="Delete" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => del(m)} />
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Medicines"
        description={`${medicines.length} products in catalogue · ${medicines.filter((m) => m.schedule !== 'OTC').length} prescription-only`}
        actions={
          <>
            <Button icon={<Upload className="h-3.5 w-3.5" />} onClick={() => setBulkOpen(true)}>Bulk import</Button>
            <Button icon={<Download className="h-3.5 w-3.5" />} onClick={() => downloadCSV('medicines', rows.map(({ m, stock }) => ({ Name: m.name, Generic: m.genericName, Manufacturer: m.manufacturer, Category: m.category, Form: m.form, HSN: m.hsn, Barcode: m.barcode, MRP: m.mrp, GST: m.gstRate, UnitsPerStrip: m.unitsPerStrip, StripsPerBox: m.stripsPerBox, Schedule: m.schedule, StockUnits: stock, Active: m.active })))}>Export</Button>
            <Button variant="primary" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => { setEdit(null); setOpen(true); }}>Add medicine</Button>
          </>
        }
      />
      <Panel>
        <Toolbar>
          <SearchInput value={q} onChange={setQ} placeholder="Name, generic, barcode, HSN…" />
          <Select className="w-40" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category"><option value="">All categories</option>{cats.map((c) => <option key={c}>{c}</option>)}</Select>
          <Select className="w-40" value={sched} onChange={(e) => setSched(e.target.value)} aria-label="Class"><option value="">All classes</option><option value="OTC">OTC</option><option value="rx">Prescription (any)</option><option value="H">Schedule H</option><option value="H1">Schedule H1</option><option value="X">Schedule X</option></Select>
          <Select className="w-32" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="active">Active</option><option value="inactive">Inactive</option><option value="">All</option></Select>
        </Toolbar>
        <DataTable columns={cols} rows={rows} rowKey={(r) => r.m.id} loading={loading} onRowClick={(r) => { setEdit(r.m); setOpen(true); }} empty={{ title: 'No medicines found', icon: <Pill className="h-5 w-5" />, action: <Button variant="primary" onClick={() => { setEdit(null); setOpen(true); }}>Add medicine</Button> }} />
      </Panel>
      <MedicineForm open={open} onClose={() => setOpen(false)} med={edit} />
      <BulkImportModal open={bulkOpen} onClose={() => setBulkOpen(false)} />
    </div>
  );
}
