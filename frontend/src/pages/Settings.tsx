import { useEffect, useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { RotateCcw } from 'lucide-react';
import type { Settings as SettingsT } from '@/types';
import { useDb } from '@/store/db';
import { useCart } from '@/features/pos/cartStore';
import { Alert, Button, Field, Input, PageHeader, Panel, Select, Switch, Tabs, Textarea } from '@/components/ui';
import { settingsService } from '@/services';
import { errorMessage } from '@/services/client';
import { confirmDialog, toast } from '@/store/ui';
import { pad } from '@/utils/id';

type Tab = 'profile' | 'invoice' | 'inventory' | 'notifications' | 'data';

const Row = ({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) => (
  <div className="grid grid-cols-1 gap-3 border-b border-line px-4 py-4 last:border-0 md:grid-cols-[260px_1fr] md:gap-8">
    <div className="min-w-0"><div className="text-[13px] font-medium">{title}</div>{desc && <p className="mt-0.5 text-xs text-slate-500">{desc}</p>}</div>
    <div className="min-w-0">{children}</div>
  </div>
);

async function save(patch: Partial<SettingsT>, section: string) {
  try { await settingsService.update(patch, section); toast.success('Settings saved', section); return true; }
  catch (e) { toast.error('Could not save', errorMessage(e)); return false; }
}

const profileSchema = z.object({
  name: z.string().trim().min(2, 'Required'),
  address: z.string().trim().min(5, 'Required'),
  city: z.string().trim().min(2, 'Required'),
  state: z.string().trim().min(2, 'Required'),
  pincode: z.string().regex(/^\d{6}$/, '6-digit PIN'),
  phone: z.string().trim().min(8, 'Required'),
  email: z.string().trim().email('Invalid email'),
  gstin: z.string().trim().toUpperCase().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'Invalid GSTIN'),
  drugLicence: z.string().trim().min(5, 'Required'),
  pharmacistInCharge: z.string().trim().min(3, 'Required'),
});

function ProfileForm() {
  const pharmacy = useDb((s) => s.settings.pharmacy);
  const { register, handleSubmit, reset, formState: { errors, isSubmitting, isDirty } } = useForm<SettingsT['pharmacy']>({ resolver: zodResolver(profileSchema), defaultValues: pharmacy });
  useEffect(() => reset(pharmacy), [pharmacy, reset]);
  const f = (k: keyof SettingsT['pharmacy'], label: string, cls = '') => (
    <Field label={label} required error={errors[k]?.message} className={cls}><Input invalid={!!errors[k]} {...register(k)} /></Field>
  );
  return (
    <form noValidate onSubmit={handleSubmit((v) => save({ pharmacy: v }, 'pharmacy profile'))}>
      <Row title="Business details" desc="Printed on every invoice header.">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{f('name', 'Pharmacy name', 'sm:col-span-2')}{f('phone', 'Phone')}{f('email', 'Email')}</div>
      </Row>
      <Row title="Address">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Street address" required error={errors.address?.message} className="sm:col-span-3"><Textarea rows={2} invalid={!!errors.address} {...register('address')} /></Field>
          {f('city', 'City')}{f('state', 'State')}{f('pincode', 'PIN code')}
        </div>
      </Row>
      <Row title="Compliance" desc="GSTIN and drug licence are mandatory on pharmacy tax invoices.">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{f('gstin', 'GSTIN')}{f('drugLicence', 'Drug licence no(s).')}{f('pharmacistInCharge', 'Registered pharmacist in charge', 'sm:col-span-2')}</div>
      </Row>
      <div className="flex justify-end gap-2 px-4 py-3"><Button disabled={!isDirty} onClick={() => reset(pharmacy)}>Discard</Button><Button type="submit" variant="primary" loading={isSubmitting} disabled={!isDirty}>Save changes</Button></div>
    </form>
  );
}

function InvoiceForm() {
  const s = useDb((st) => st.settings);
  const [tax, setTax] = useState(s.tax);
  const [inv, setInv] = useState(s.invoice);
  const [err, setErr] = useState('');
  useEffect(() => { setTax(s.tax); setInv(s.invoice); }, [s.tax, s.invoice]);
  const dirty = JSON.stringify(tax) !== JSON.stringify(s.tax) || JSON.stringify(inv) !== JSON.stringify(s.invoice);
  const submit = async () => {
    setErr('');
    if (!inv.prefix.trim()) return setErr('Invoice prefix is required');
    if (!Number.isInteger(inv.nextNumber) || inv.nextNumber < 1) return setErr('Next number must be a positive whole number');
    if (inv.nextNumber < s.invoice.nextNumber && !(await confirmDialog({ title: 'Lower the invoice counter?', message: 'This may create duplicate invoice numbers.', confirmLabel: 'Continue', tone: 'danger' }))) return;
    save({ tax, invoice: inv }, 'tax & invoice');
  };
  return (
    <div>
      <Row title="GST pricing" desc="Indian retail pharmacy prices are normally GST-inclusive (MRP).">
        <div className="space-y-3">
          <Switch checked={tax.inclusivePricing} onChange={(v) => setTax({ ...tax, inclusivePricing: v })} label="Selling prices include GST" description={tax.inclusivePricing ? 'GST is extracted from the selling price.' : 'GST is added on top of the selling price at billing.'} />
          <Field label="Default GST rate for new medicines" className="max-w-xs"><Select value={tax.defaultGstRate} onChange={(e) => setTax({ ...tax, defaultGstRate: Number(e.target.value) as typeof tax.defaultGstRate })}>{[0, 5, 12, 18].map((r) => <option key={r} value={r}>{r}%</option>)}</Select></Field>
        </div>
      </Row>
      <Row title="Invoice numbering" desc={`Next invoice: ${inv.prefix}${pad(inv.nextNumber || 0)}`}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Prefix"><Input value={inv.prefix} onChange={(e) => setInv({ ...inv, prefix: e.target.value })} /></Field>
          <Field label="Next number"><Input type="number" min={1} value={inv.nextNumber} onChange={(e) => setInv({ ...inv, nextNumber: parseInt(e.target.value) || 0 })} /></Field>
        </div>
      </Row>
      <Row title="Print layout">
        <div className="space-y-3">
          <Field label="Default format" className="max-w-xs"><Select value={inv.defaultFormat} onChange={(e) => setInv({ ...inv, defaultFormat: e.target.value as 'a4' | 'thermal' })}><option value="a4">A4 (PDF)</option><option value="thermal">80mm thermal</option></Select></Field>
          <Switch checked={inv.showHsn} onChange={(v) => setInv({ ...inv, showHsn: v })} label="Show HSN codes" />
          <Switch checked={inv.showBatch} onChange={(v) => setInv({ ...inv, showBatch: v })} label="Show batch & expiry" />
          <Field label="Footer note"><Textarea rows={2} value={inv.footerNote} onChange={(e) => setInv({ ...inv, footerNote: e.target.value })} /></Field>
        </div>
      </Row>
      {err && <div className="px-4 pt-3"><Alert tone="danger">{err}</Alert></div>}
      <div className="flex justify-end gap-2 px-4 py-3"><Button disabled={!dirty} onClick={() => { setTax(s.tax); setInv(s.invoice); }}>Discard</Button><Button variant="primary" disabled={!dirty} onClick={submit}>Save changes</Button></div>
    </div>
  );
}

function InventoryForm() {
  const cur = useDb((s) => s.settings.inventory);
  const [v, setV] = useState(cur);
  useEffect(() => setV(cur), [cur]);
  const dirty = JSON.stringify(v) !== JSON.stringify(cur);
  return (
    <div>
      <Row title="Expiry blocking" desc="Batches expiring within this many days are blocked at POS. Expired stock is always blocked.">
        <Field label="Block sale within (days)" className="max-w-xs"><Input type="number" min={0} max={180} value={v.blockSaleWithinDays} onChange={(e) => setV({ ...v, blockSaleWithinDays: Math.max(0, Math.min(180, parseInt(e.target.value) || 0)) })} /></Field>
      </Row>
      <Row title="Loose tablets" desc="Allow cutting strips to sell individual tablets/capsules.">
        <Switch checked={v.allowLooseTablets} onChange={(x) => setV({ ...v, allowLooseTablets: x })} label="Allow loose tablet sales" />
      </Row>
      <div className="flex justify-end gap-2 px-4 py-3"><Button disabled={!dirty} onClick={() => setV(cur)}>Discard</Button><Button variant="primary" disabled={!dirty} onClick={() => save({ inventory: v }, 'inventory rules')}>Save changes</Button></div>
    </div>
  );
}

function NotificationForm() {
  const cur = useDb((s) => s.settings.notifications);
  const [v, setV] = useState(cur);
  useEffect(() => setV(cur), [cur]);
  const dirty = JSON.stringify(v) !== JSON.stringify(cur);
  return (
    <div>
      <Row title="Alert types" desc="Alerts appear in the header bell and Notifications page.">
        <div className="space-y-3">
          <Switch checked={v.lowStock} onChange={(x) => setV({ ...v, lowStock: x })} label="Low stock" description="When sellable stock falls to or below the reorder level." />
          <Switch checked={v.expiry} onChange={(x) => setV({ ...v, expiry: x })} label="Expiry" description="Batches approaching or past expiry." />
          <Switch checked={v.payments} onChange={(x) => setV({ ...v, payments: x })} label="Payments" description="Overdue supplier invoices and customers near credit limit." />
        </div>
      </Row>
      <Row title="Expiry alert window">
        <Select className="max-w-xs" value={v.expiryWindowDays} disabled={!v.expiry} onChange={(e) => setV({ ...v, expiryWindowDays: Number(e.target.value) as 30 | 60 | 90 })}><option value={30}>30 days</option><option value={60}>60 days</option><option value={90}>90 days</option></Select>
      </Row>
      <div className="flex justify-end gap-2 px-4 py-3"><Button disabled={!dirty} onClick={() => setV(cur)}>Discard</Button><Button variant="primary" disabled={!dirty} onClick={() => save({ notifications: v }, 'notification preferences')}>Save changes</Button></div>
    </div>
  );
}

function DataPanel() {
  const resetCart = useCart((s) => s.reset);
  return (
    <div>
      <Row title="Storage" desc="Only non-sensitive demo data is kept in this browser's localStorage. Prescription images and passwords are never stored.">
        <Alert tone="info">When the backend is connected (set <code>VITE_USE_MOCK_API=false</code>), data will come from the API instead.</Alert>
      </Row>
      <Row title="Reset demo data" desc="Restore the original sample pharmacy. All local changes will be lost.">
        <Button variant="danger" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={async () => {
          if (!(await confirmDialog({ title: 'Reset all demo data?', message: 'Sales, purchases, stock and settings will return to the initial sample state.', confirmLabel: 'Reset data', tone: 'danger' }))) return;
          await settingsService.reset();
          resetCart();
          toast.success('Demo data reset');
        }}>Reset demo data</Button>
      </Row>
    </div>
  );
}

export default function Settings() {
  const [tab, setTab] = useState<Tab>('profile');
  return (
    <div className="space-y-4">
      <PageHeader title="Settings" description="Pharmacy profile, tax, invoicing and alert preferences." />
      <Panel>
        <div className="border-b border-line px-3 py-2">
          <Tabs value={tab} onChange={setTab} tabs={[{ value: 'profile', label: 'Pharmacy profile' }, { value: 'invoice', label: 'Tax & invoice' }, { value: 'inventory', label: 'Inventory rules' }, { value: 'notifications', label: 'Notifications' }, { value: 'data', label: 'Data' }]} />
        </div>
        {tab === 'profile' && <ProfileForm />}
        {tab === 'invoice' && <InvoiceForm />}
        {tab === 'inventory' && <InventoryForm />}
        {tab === 'notifications' && <NotificationForm />}
        {tab === 'data' && <DataPanel />}
      </Panel>
    </div>
  );
}
