import { useMemo, useState } from 'react';
import { Ban, CalendarClock, RotateCcw, ShieldAlert, Truck } from 'lucide-react';
import type { Batch, SupplierReturn } from '@/types';
import { useDb } from '@/store/db';
import { usePageLoad, usePermissions } from '@/hooks';
import { Alert, Button, Cell, DataTable, Field, Modal, PageHeader, Panel, Select, StatStrip, Tabs, Textarea, type Column } from '@/components/ui';
import { BatchStatusBadge, ExpiryBadge } from '@/components/common/status';
import { inventoryService, supplierService } from '@/services';
import { errorMessage } from '@/services/client';
import { confirmDialog, toast } from '@/store/ui';
import { batchValue, expiryBand, formatQty, isExpired } from '@/utils/pharmacy';
import { fmtDate, money } from '@/utils/format';

type Tab = 'expired' | 'd30' | 'd60' | 'd90' | 'quarantined';

export default function Expiry() {
  const loading = usePageLoad();
  const { can } = usePermissions();
  const { batches, medicines, suppliers, supplierReturns } = useDb();
  const medMap = useMemo(() => new Map(medicines.map((m) => [m.id, m])), [medicines]);
  const supMap = useMemo(() => new Map(suppliers.map((s) => [s.id, s])), [suppliers]);
  const [tab, setTab] = useState<Tab>('expired');
  const [sel, setSel] = useState<string[]>([]);
  const [returnOpen, setReturnOpen] = useState(false);
  const [reason, setReason] = useState<SupplierReturn['reason']>('expired');
  const [supplierId, setSupplierId] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const groups = useMemo(() => {
    const g: Record<Tab, Batch[]> = { expired: [], d30: [], d60: [], d90: [], quarantined: [] };
    batches.forEach((b) => {
      if (b.quantity <= 0) return;
      if (b.status === 'quarantined') return g.quarantined.push(b);
      if (b.status !== 'active') return;
      const band = expiryBand(b.expiryDate);
      if (band !== 'ok') g[band].push(b);
    });
    Object.values(g).forEach((l) => l.sort((a, b) => a.expiryDate.localeCompare(b.expiryDate)));
    return g;
  }, [batches]);
  const value = (l: Batch[]) => l.reduce((a, b) => a + batchValue(b, medMap.get(b.medicineId)), 0);
  const rows = groups[tab];
  const selected = rows.filter((b) => sel.includes(b.id));
  const changeTab = (t: Tab) => { setTab(t); setSel([]); };

  const run = async (fn: () => Promise<unknown>, msg: string) => {
    setBusy(true);
    try { await fn(); toast.success(msg); setSel([]); } catch (e) { toast.error('Action failed', errorMessage(e)); } finally { setBusy(false); }
  };
  const quarantine = () => run(() => inventoryService.quarantine(sel, tab === 'expired' ? 'Expired stock' : 'Near-expiry hold'), `${sel.length} batch(es) moved to quarantine`);
  const writeOff = async () => {
    if (!(await confirmDialog({ title: `Write off ${sel.length} batch(es)?`, message: `Stock worth ${money(value(selected))} at cost will be removed and recorded as an expiry loss. This cannot be undone.`, confirmLabel: 'Write off', tone: 'danger' }))) return;
    run(() => inventoryService.writeOff(sel, 'Expired — destroyed'), 'Stock written off');
  };
  const openReturn = () => {
    const sups = Array.from(new Set(selected.map((b) => b.supplierId).filter(Boolean)));
    setSupplierId(sups.length === 1 ? (sups[0] as string) : '');
    setReason(tab === 'expired' || selected.some(isExpired) ? 'expired' : 'near_expiry');
    setNote('');
    setReturnOpen(true);
  };
  const submitReturn = async () => {
    if (!supplierId) return toast.error('Select a supplier');
    await run(() => supplierService.createReturn({ supplierId, reason, items: selected.map((b) => ({ batchId: b.id, qty: b.quantity })) }), 'Supplier return created');
    setReturnOpen(false);
  };

  const cols: Column<Batch>[] = [
    { key: 'med', header: 'Medicine', cell: (b) => <Cell title={medMap.get(b.medicineId)?.name} sub={medMap.get(b.medicineId)?.manufacturer} />, sort: (b) => medMap.get(b.medicineId)?.name ?? '' },
    { key: 'batch', header: 'Batch', cell: (b) => <span className="tabular">{b.batchNo}</span> },
    { key: 'exp', header: 'Expiry', cell: (b) => <div className="flex flex-col items-start gap-0.5"><ExpiryBadge date={b.expiryDate} /><span className="text-[11px] text-slate-500">{fmtDate(b.expiryDate)}</span></div>, sort: (b) => b.expiryDate },
    { key: 'qty', header: 'Quantity', cell: (b) => formatQty(medMap.get(b.medicineId), b.quantity), align: 'right' },
    { key: 'val', header: 'Value at cost', cell: (b) => money(batchValue(b, medMap.get(b.medicineId))), align: 'right', sort: (b) => batchValue(b, medMap.get(b.medicineId)) },
    { key: 'sup', header: 'Supplier', cell: (b) => <span className="block max-w-[180px] truncate text-slate-600">{b.supplierId ? supMap.get(b.supplierId)?.name : '—'}</span>, hideBelow: 'lg' },
    { key: 'st', header: 'Status', cell: (b) => BatchStatusBadge(b.status), hideBelow: 'md' },
  ];

  const tabLabel: Record<Tab, string> = { expired: 'Expired', d30: '≤ 30 days', d60: '31–60 days', d90: '61–90 days', quarantined: 'Quarantine' };

  return (
    <div className="space-y-4">
      <PageHeader title="Expiry management" description="Track near-expiry stock, quarantine expired batches and return them to suppliers. Expired and blocked batches can't be billed." />
      <StatStrip loading={loading} items={[
        { label: 'Expired (in stock)', value: money(value(groups.expired)), hint: `${groups.expired.length} batches`, tone: 'danger' },
        { label: 'Expiring ≤ 30d', value: money(value(groups.d30)), hint: `${groups.d30.length} batches`, tone: 'warning' },
        { label: '31–60 days', value: money(value(groups.d60)), hint: `${groups.d60.length} batches` },
        { label: '61–90 days', value: money(value(groups.d90)), hint: `${groups.d90.length} batches` },
        { label: 'Quarantined', value: money(value(groups.quarantined)), hint: `${groups.quarantined.length} batches` },
        { label: 'Supplier returns', value: supplierReturns.length, hint: `${supplierReturns.filter((r) => r.status === 'pending').length} awaiting credit` },
      ]} />
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
          <Tabs value={tab} onChange={changeTab} tabs={(Object.keys(tabLabel) as Tab[]).map((t) => ({ value: t, label: tabLabel[t], count: groups[t].length }))} />
        </div>
        <div className="flex min-h-12 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
          <span className="mr-auto text-xs text-slate-500">{sel.length ? `${sel.length} selected · ${money(value(selected))}` : 'Select batches to take action'}</span>
          {can('inventory.adjust') && tab !== 'quarantined' && <Button size="sm" icon={<ShieldAlert className="h-3.5 w-3.5" />} disabled={!sel.length || busy} onClick={quarantine}>Quarantine</Button>}
          {can('inventory.adjust') && tab === 'quarantined' && <Button size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />} disabled={sel.length !== 1 || busy || selected.some(isExpired)} title="Release a non-expired batch back to sale" onClick={() => run(() => inventoryService.restore(sel[0]), 'Batch released for sale')}>Release</Button>}
          {can('suppliers') && <Button size="sm" icon={<Truck className="h-3.5 w-3.5" />} disabled={!sel.length || busy} onClick={openReturn}>Return to supplier</Button>}
          {can('inventory.adjust') && (tab === 'expired' || tab === 'quarantined') && <Button size="sm" variant="danger" icon={<Ban className="h-3.5 w-3.5" />} disabled={!sel.length || busy} onClick={writeOff}>Write off</Button>}
        </div>
        <DataTable columns={cols} rows={rows} rowKey={(b) => b.id} loading={loading} selectable selected={sel} onSelect={setSel} defaultSort={{ key: 'exp', dir: 'asc' }} empty={{ title: `No batches in “${tabLabel[tab]}”`, description: 'Nothing needs attention here.', icon: <CalendarClock className="h-5 w-5" /> }} />
      </Panel>

      <Modal open={returnOpen} onClose={() => setReturnOpen(false)} title="Return to supplier" description={`${selected.length} batch(es) · ${money(value(selected))} at cost`} footer={<><Button onClick={() => setReturnOpen(false)}>Cancel</Button><Button variant="primary" loading={busy} onClick={submitReturn}>Create return</Button></>}>
        <div className="space-y-3">
          {new Set(selected.map((b) => b.supplierId)).size > 1 && <Alert tone="warning">Selected batches came from different suppliers. Create separate returns per supplier for accurate credit notes.</Alert>}
          <Field label="Supplier" required><Select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}><option value="">Select supplier…</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
          <Field label="Reason"><Select value={reason} onChange={(e) => setReason(e.target.value as typeof reason)}><option value="expired">Expired</option><option value="near_expiry">Near expiry</option><option value="damaged">Damaged</option><option value="other">Other</option></Select></Field>
          <Field label="Note"><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" /></Field>
          <ul className="max-h-40 divide-y divide-line overflow-y-auto rounded-md border border-line text-xs">
            {selected.map((b) => <li key={b.id} className="flex justify-between gap-3 px-3 py-1.5"><span className="truncate">{medMap.get(b.medicineId)?.name} · {b.batchNo}</span><span className="shrink-0 tabular">{formatQty(medMap.get(b.medicineId), b.quantity)}</span></li>)}
          </ul>
        </div>
      </Modal>
    </div>
  );
}
