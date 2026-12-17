import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { ArrowLeft, PackagePlus, Trash2 } from 'lucide-react';
import type { GstRate, Medicine, PurchaseItem } from '@/types';
import { useDb } from '@/store/db';
import { Alert, Button, Field, Input, PageHeader, Panel, Select, Textarea } from '@/components/ui';
import { MedicinePicker } from '@/components/common/MedicinePicker';
import { purchaseService } from '@/services';
import { errorMessage } from '@/services/client';
import { toast } from '@/store/ui';
import { purchaseLine, purchaseTotals } from '@/utils/pharmacy';
import { money, round2 } from '@/utils/format';
import { addDays, isoDate, today } from '@/utils/date';
import { cn } from '@/utils/cn';

type Row = Omit<PurchaseItem, 'qty' | 'freeQty' | 'purchasePrice' | 'mrp' | 'sellingPrice' | 'discountPct'> & { key: string; qty: string; freeQty: string; purchasePrice: string; mrp: string; sellingPrice: string; discountPct: string };

const itemSchema = z
  .object({
    batchNo: z.string().trim().min(2, 'Batch no. required'),
    mfgDate: z.string().min(1, 'Required'),
    expiryDate: z.string().min(1, 'Required'),
    qty: z.number().int('Whole strips').positive('Qty > 0'),
    freeQty: z.number().int().min(0),
    purchasePrice: z.number().positive('Rate > 0'),
    mrp: z.number().positive('MRP > 0'),
    sellingPrice: z.number().positive('Price > 0'),
    discountPct: z.number().min(0).max(100),
  })
  .refine((v) => v.expiryDate > today(), { path: ['expiryDate'], message: 'Must be a future date' })
  .refine((v) => v.mfgDate < v.expiryDate && v.mfgDate <= today(), { path: ['mfgDate'], message: 'Invalid mfg date' })
  .refine((v) => v.sellingPrice <= v.mrp, { path: ['sellingPrice'], message: 'Exceeds MRP' })
  .refine((v) => v.purchasePrice < v.mrp, { path: ['purchasePrice'], message: 'Rate ≥ MRP' });

const newRow = (m: Medicine): Row => ({
  key: Math.random().toString(36).slice(2),
  medicineId: m.id,
  batchNo: '',
  mfgDate: isoDate(addDays(new Date(), -60)),
  expiryDate: isoDate(addDays(new Date(), 540)),
  qty: '',
  freeQty: '0',
  purchasePrice: String(round2((m.mrp / (1 + m.gstRate / 100)) * 0.72)),
  mrp: String(m.mrp),
  sellingPrice: String(m.mrp),
  gstRate: m.gstRate,
  discountPct: '0',
});

const toItem = (r: Row): PurchaseItem => ({ ...r, qty: Number(r.qty) || 0, freeQty: Number(r.freeQty) || 0, purchasePrice: Number(r.purchasePrice) || 0, mrp: Number(r.mrp) || 0, sellingPrice: Number(r.sellingPrice) || 0, discountPct: Number(r.discountPct) || 0 });

export default function PurchaseForm() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const { suppliers, medicines } = useDb();
  const medMap = useMemo(() => new Map(medicines.map((m) => [m.id, m])), [medicines]);
  const [supplierId, setSupplierId] = useState('');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(today());
  const [rows, setRows] = useState<Row[]>([]);
  const [paid, setPaid] = useState('0');
  const [mode, setMode] = useState<'bank' | 'upi' | 'cash' | 'card'>('bank');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const id = params.get('medicine');
    const m = id && medMap.get(id);
    if (m) setRows((r) => (r.length ? r : [newRow(m)]));
  }, [params, medMap]);

  const items = rows.map(toItem);
  const t = purchaseTotals(items);
  const upd = (key: string, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));

  const submit = async () => {
    const e: Record<string, string> = {};
    if (!supplierId) e.supplierId = 'Select a supplier';
    if (!invoiceNo.trim()) e.invoiceNo = 'Invoice number is required';
    if (!invoiceDate || invoiceDate > today()) e.invoiceDate = 'Invalid invoice date';
    if (!rows.length) e.items = 'Add at least one medicine';
    const seen = new Set<string>();
    rows.forEach((r, i) => {
      const res = itemSchema.safeParse(toItem(r));
      if (!res.success) res.error.issues.forEach((iss) => (e[`${r.key}.${String(iss.path[0])}`] ??= iss.message));
      const k = `${r.medicineId}|${r.batchNo.trim().toLowerCase()}`;
      if (r.batchNo.trim() && seen.has(k)) e[`${r.key}.batchNo`] = `Duplicate of row ${i}`;
      seen.add(k);
    });
    const p = Number(paid) || 0;
    if (p < 0 || p > t.total) e.paid = `Must be between 0 and ${money(t.total)}`;
    setErrors(e);
    if (Object.keys(e).length) return toast.error('Please fix the highlighted fields');
    setBusy(true);
    try {
      const rec = await purchaseService.create({ supplierId, invoiceNo, invoiceDate, items, paid: p, paymentMode: mode, notes: notes || undefined });
      toast.success('Purchase saved', `${rec.invoiceNo} · ${items.length} batches added to stock`);
      nav('/purchases');
    } catch (err) {
      toast.error('Could not save purchase', errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const err = (k: string) => errors[k];
  const cellInput = (r: Row, f: keyof Row, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="min-w-0">
      <Input value={r[f] as string} invalid={!!err(`${r.key}.${f}`)} onChange={(e) => upd(r.key, { [f]: e.target.value } as Partial<Row>)} {...props} />
      {err(`${r.key}.${f}`) && <div className="mt-0.5 truncate text-[10px] text-red-600" title={err(`${r.key}.${f}`)}>{err(`${r.key}.${f}`)}</div>}
    </div>
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="New purchase"
        description="Enter the supplier invoice. Quantities are in strips / packs; free goods are added to stock at zero cost."
        actions={<Button icon={<ArrowLeft className="h-3.5 w-3.5" />} onClick={() => nav('/purchases')}>Back to purchases</Button>}
      />
      <Panel title="Invoice details" bodyClassName="grid grid-cols-1 gap-3 p-4 sm:grid-cols-3">
        <Field label="Supplier" required error={err('supplierId')}>
          <Select value={supplierId} invalid={!!err('supplierId')} onChange={(e) => setSupplierId(e.target.value)}>
            <option value="">Select supplier…</option>
            {suppliers.filter((s) => s.active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>
        <Field label="Supplier invoice no." required error={err('invoiceNo')}><Input value={invoiceNo} invalid={!!err('invoiceNo')} onChange={(e) => setInvoiceNo(e.target.value)} placeholder="INV-1234" /></Field>
        <Field label="Invoice date" required error={err('invoiceDate')}><Input type="date" max={today()} value={invoiceDate} invalid={!!err('invoiceDate')} onChange={(e) => setInvoiceDate(e.target.value)} /></Field>
      </Panel>

      <Panel title="Items" description={`${rows.length} line${rows.length === 1 ? '' : 's'}`}>
        <div className="border-b border-line p-3">
          <MedicinePicker allowOutOfStock onPick={(m) => setRows((r) => [...r, newRow(m)])} placeholder="Add medicine to this purchase…" />
          {err('items') && <div className="mt-1 text-[11px] text-red-600">{err('items')}</div>}
        </div>
        {rows.length === 0 ? (
          <div className="px-4 py-10 text-center text-xs text-slate-500">Search above to add medicines from the supplier invoice.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px] text-[13px]">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2 text-left">Medicine</th>
                  <th className="w-[110px] px-1.5 py-2 text-left">Batch</th>
                  <th className="w-[128px] px-1.5 py-2 text-left">Mfg</th>
                  <th className="w-[128px] px-1.5 py-2 text-left">Expiry</th>
                  <th className="w-[68px] px-1.5 py-2 text-right">Qty</th>
                  <th className="w-[60px] px-1.5 py-2 text-right">Free</th>
                  <th className="w-[84px] px-1.5 py-2 text-right">Rate</th>
                  <th className="w-[80px] px-1.5 py-2 text-right">MRP</th>
                  <th className="w-[84px] px-1.5 py-2 text-right">Sell</th>
                  <th className="w-[60px] px-1.5 py-2 text-right">Disc%</th>
                  <th className="w-[70px] px-1.5 py-2 text-right">GST</th>
                  <th className="w-[96px] px-3 py-2 text-right">Amount</th>
                  <th className="w-9" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const m = medMap.get(r.medicineId);
                  return (
                    <tr key={r.key} className="border-t border-line align-top">
                      <td className="px-3 py-2"><div className="max-w-[200px]"><div className="truncate font-medium">{m?.name}</div><div className="truncate text-[11px] text-slate-500">{m && (m.unitsPerStrip > 1 ? `${m.unitsPerStrip} per strip` : m.form)}</div></div></td>
                      <td className="px-1.5 py-2">{cellInput(r, 'batchNo', { placeholder: 'AB1234' })}</td>
                      <td className="px-1.5 py-2">{cellInput(r, 'mfgDate', { type: 'date', max: today() })}</td>
                      <td className="px-1.5 py-2">{cellInput(r, 'expiryDate', { type: 'date', min: today() })}</td>
                      <td className="px-1.5 py-2">{cellInput(r, 'qty', { type: 'number', min: 1, className: 'text-right' })}</td>
                      <td className="px-1.5 py-2">{cellInput(r, 'freeQty', { type: 'number', min: 0 })}</td>
                      <td className="px-1.5 py-2">{cellInput(r, 'purchasePrice', { type: 'number', step: '0.01' })}</td>
                      <td className="px-1.5 py-2">{cellInput(r, 'mrp', { type: 'number', step: '0.01' })}</td>
                      <td className="px-1.5 py-2">{cellInput(r, 'sellingPrice', { type: 'number', step: '0.01' })}</td>
                      <td className="px-1.5 py-2">{cellInput(r, 'discountPct', { type: 'number', min: 0, max: 100 })}</td>
                      <td className="px-1.5 py-2">
                        <Select value={String(r.gstRate)} onChange={(e) => upd(r.key, { gstRate: Number(e.target.value) as GstRate })} aria-label="GST">{[0, 5, 12, 18].map((g) => <option key={g} value={g}>{g}%</option>)}</Select>
                      </td>
                      <td className="px-3 py-2 pt-3.5 text-right font-medium tabular">{money(purchaseLine(toItem(r)).total)}</td>
                      <td className="py-2 pr-2"><Button iconOnly size="sm" variant="ghost" aria-label="Remove row" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => setRows(rows.filter((x) => x.key !== r.key))} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_360px]">
        <Panel title="Payment & notes" bodyClassName="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
          <Field label="Amount paid now (₹)" error={err('paid')} hint="Leave 0 to record on credit">
            <div className="flex gap-2">
              <Input type="number" min={0} value={paid} invalid={!!err('paid')} onChange={(e) => setPaid(e.target.value)} />
              <Button size="sm" onClick={() => setPaid(String(t.total))}>Full</Button>
            </div>
          </Field>
          <Field label="Payment mode"><Select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}><option value="bank">Bank / NEFT</option><option value="upi">UPI</option><option value="cash">Cash</option><option value="card">Card</option></Select></Field>
          <Field label="Notes" className="sm:col-span-2"><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        </Panel>
        <Panel title="Summary" bodyClassName="p-4">
          <div className="space-y-1.5 text-[13px]">
            {[['Gross', t.subtotal], ['Trade discount', -t.discount], ['Taxable', t.taxable], ['GST (input)', t.taxTotal], ['Round off', t.roundOff]].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 text-slate-600"><span>{k}</span><span className="tabular">{money(Number(v))}</span></div>
            ))}
            <div className="flex justify-between gap-3 border-t border-line pt-2 text-base font-semibold"><span>Invoice total</span><span className="tabular">{money(t.total)}</span></div>
            <div className={cn('flex justify-between gap-3 text-xs', t.total - (Number(paid) || 0) > 0 ? 'text-red-600' : 'text-emerald-700')}><span>Balance payable</span><span className="tabular">{money(Math.max(0, t.total - (Number(paid) || 0)))}</span></div>
          </div>
          {Object.keys(errors).length > 0 && <div className="mt-3"><Alert tone="danger">Some fields need attention.</Alert></div>}
          <Button variant="primary" size="md" className="mt-4 w-full" icon={<PackagePlus className="h-4 w-4" />} loading={busy} onClick={submit}>Save purchase & add stock</Button>
        </Panel>
      </div>
    </div>
  );
}
