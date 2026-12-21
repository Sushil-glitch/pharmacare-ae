import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Download, PackagePlus, SlidersHorizontal } from 'lucide-react';
import type { Batch, Medicine, StockMovement } from '@/types';
import { useDb } from '@/store/db';
import { usePageLoad, usePermissions } from '@/hooks';
import { Alert, Badge, Button, Cell, DataTable, Field, Input, Modal, PageHeader, Panel, SearchInput, Select, StatStrip, Tabs, Textarea, Toolbar, type Column } from '@/components/ui';
import { BatchStatusBadge, ExpiryBadge } from '@/components/common/status';
import { inventoryService } from '@/services';
import { errorMessage } from '@/services/client';
import { toast } from '@/store/ui';
import { batchMrpValue, batchValue, expiryBand, formatQty, stockOf } from '@/utils/pharmacy';
import { compactMoney, fmtDate, fmtDateTime, money, titleCase } from '@/utils/format';
import { downloadCSV } from '@/utils/csv';
import { cn } from '@/utils/cn';

type Tab = 'batches' | 'low' | 'movements';
const REASONS = ['Physical count correction', 'Damaged / broken', 'Lost / theft', 'Sample / free issue', 'Opening stock', 'Other'];

function AdjustModal({ batch, med, onClose }: { batch: Batch | null; med?: Medicine; onClose: () => void }) {
  const [dir, setDir] = useState<'add' | 'remove'>('remove');
  const [unit, setUnit] = useState<'strip' | 'tablet'>('strip');
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState(REASONS[0]);
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (batch) { setDir('remove'); setUnit('strip'); setQty(''); setReason(REASONS[0]); setNote(''); setErr(''); }
  }, [batch]);
  if (!batch || !med) return <Modal open={false} onClose={onClose} title="">{null}</Modal>;
  const factor = unit === 'strip' ? med.unitsPerStrip : 1;
  const base = (parseInt(qty) || 0) * factor;
  const after = batch.quantity + (dir === 'add' ? base : -base);
  const submit = async () => {
    setErr('');
    if (!base) return setErr('Enter a quantity greater than zero');
    if (after < 0) return setErr(`Cannot remove more than available (${formatQty(med, batch.quantity)})`);
    if (reason === 'Other' && !note.trim()) return setErr('Describe the reason');
    setBusy(true);
    try {
      await inventoryService.adjust(batch.id, dir === 'add' ? base : -base, note.trim() ? `${reason}: ${note.trim()}` : reason);
      toast.success('Stock adjusted', `${med.name} · ${batch.batchNo} now ${formatQty(med, after)}`);
      onClose();
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={!!batch} onClose={onClose} title="Adjust stock" description={`${med.name} · Batch ${batch.batchNo}`} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={submit}>Apply adjustment</Button></>}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="grid grid-cols-2 gap-1.5">
          {(['remove', 'add'] as const).map((d) => (
            <button type="button" key={d} onClick={() => setDir(d)} className={cn('h-9 rounded-md border text-[13px] font-medium', dir === d ? (d === 'add' ? 'border-emerald-500 bg-emerald-50 text-emerald-800' : 'border-red-400 bg-red-50 text-red-700') : 'border-line text-slate-600 hover:bg-slate-50')}>
              {d === 'add' ? 'Increase stock' : 'Decrease stock'}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-[1fr_120px] gap-2">
          <Field label="Quantity"><Input type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} autoFocus /></Field>
          <Field label="Unit">
            <Select value={unit} onChange={(e) => setUnit(e.target.value as 'strip' | 'tablet')} disabled={med.unitsPerStrip === 1}>
              <option value="strip">{med.unitsPerStrip > 1 ? 'Strips' : 'Units'}</option>
              {med.unitsPerStrip > 1 && <option value="tablet">Tablets</option>}
            </Select>
          </Field>
        </div>
        <Field label="Reason"><Select value={reason} onChange={(e) => setReason(e.target.value)}>{REASONS.map((r) => <option key={r}>{r}</option>)}</Select></Field>
        <Field label="Note"><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional details for the audit trail" /></Field>
        <div className="grid grid-cols-2 gap-2 rounded-md bg-slate-50 p-3 text-xs">
          <div><div className="text-slate-500">Current</div><div className="mt-0.5 font-medium">{formatQty(med, batch.quantity)}</div></div>
          <div><div className="text-slate-500">After adjustment</div><div className={cn('mt-0.5 font-medium', after < 0 && 'text-red-600')}>{after < 0 ? 'Not allowed' : formatQty(med, after)}</div></div>
        </div>
        {err && <Alert tone="danger">{err}</Alert>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

export default function Inventory() {
  const loading = usePageLoad();
  const nav = useNavigate();
  const { can } = usePermissions();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) || 'batches';
  const { medicines, batches, movements, settings } = useDb();
  const medMap = useMemo(() => new Map(medicines.map((m) => [m.id, m])), [medicines]);
  const batchMap = useMemo(() => new Map(batches.map((b) => [b.id, b])), [batches]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('active');
  const [band, setBand] = useState('');
  const [mvType, setMvType] = useState('');
  const [adjust, setAdjust] = useState<Batch | null>(null);

  const batchRows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return batches
      .filter((b) => (status === 'all' || b.status === status) && (status === 'all' || status !== 'active' || b.quantity > 0))
      .filter((b) => !band || expiryBand(b.expiryDate) === band)
      .filter((b) => {
        const m = medMap.get(b.medicineId);
        return !t || b.batchNo.toLowerCase().includes(t) || m?.name.toLowerCase().includes(t) || m?.genericName.toLowerCase().includes(t);
      });
  }, [batches, status, band, q, medMap]);

  const lowRows = useMemo(
    () => medicines.filter((m) => m.active).map((m) => ({ m, q: stockOf(m.id, batches, settings), total: stockOf(m.id, batches) })).filter((x) => x.q <= x.m.reorderLevel && (!q || x.m.name.toLowerCase().includes(q.toLowerCase()))).sort((a, b) => a.q / (a.m.reorderLevel || 1) - b.q / (b.m.reorderLevel || 1)),
    [medicines, batches, settings, q],
  );
  const mvRows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return movements.filter((mv) => (!mvType || mv.type === mvType) && (!t || medMap.get(mv.medicineId)?.name.toLowerCase().includes(t) || (mv.ref ?? '').toLowerCase().includes(t) || batchMap.get(mv.batchId)?.batchNo.toLowerCase().includes(t)));
  }, [movements, mvType, q, medMap, batchMap]);

  const live = batches.filter((b) => b.status === 'active' && b.quantity > 0);
  const cost = live.reduce((a, b) => a + batchValue(b, medMap.get(b.medicineId)), 0);
  const mrpVal = live.reduce((a, b) => a + batchMrpValue(b, medMap.get(b.medicineId)), 0);

  const bCols: Column<Batch>[] = [
    { key: 'med', header: 'Medicine', cell: (b) => <Cell title={medMap.get(b.medicineId)?.name} sub={medMap.get(b.medicineId)?.genericName} />, sort: (b) => medMap.get(b.medicineId)?.name ?? '' },
    { key: 'batch', header: 'Batch', cell: (b) => <Cell title={<span className="font-normal tabular">{b.batchNo}</span>} sub={`Mfg ${fmtDate(b.mfgDate)}`} />, sort: (b) => b.batchNo },
    { key: 'exp', header: 'Expiry', cell: (b) => <div className="flex flex-col items-start gap-0.5"><ExpiryBadge date={b.expiryDate} /><span className="text-[11px] text-slate-500">{fmtDate(b.expiryDate)}</span></div>, sort: (b) => b.expiryDate },
    { key: 'qty', header: 'Quantity', cell: (b) => formatQty(medMap.get(b.medicineId), b.quantity), align: 'right', sort: (b) => b.quantity },
    { key: 'cost', header: 'Cost / strip', cell: (b) => money(b.purchasePrice), align: 'right', hideBelow: 'lg' },
    { key: 'sell', header: 'Sell / MRP', cell: (b) => <Cell className="ml-auto text-right" title={<span className="font-normal">{money(b.sellingPrice)}</span>} sub={`MRP ${money(b.mrp)}`} />, align: 'right', hideBelow: 'md' },
    { key: 'val', header: 'Value', cell: (b) => money(batchValue(b, medMap.get(b.medicineId))), align: 'right', sort: (b) => batchValue(b, medMap.get(b.medicineId)), hideBelow: 'md' },
    { key: 'st', header: 'Status', cell: (b) => BatchStatusBadge(b.status), hideBelow: 'sm' },
    { key: 'act', header: '', align: 'right', cell: (b) => can('inventory.adjust') && b.status === 'active' && <Button size="xs" variant="ghost" icon={<SlidersHorizontal className="h-3 w-3" />} onClick={(e) => { e.stopPropagation(); setAdjust(b); }}>Adjust</Button> },
  ];
  type LowRow = (typeof lowRows)[number];
  const lCols: Column<LowRow>[] = [
    { key: 'med', header: 'Medicine', cell: ({ m }) => <Cell title={m.name} sub={`${m.manufacturer} · Rack ${m.rack ?? '—'}`} /> },
    { key: 'sell', header: 'Sellable', cell: ({ m, q }) => <span className={q === 0 ? 'font-medium text-red-600' : 'font-medium text-amber-700'}>{formatQty(m, q)}</span>, align: 'right', sort: (r) => r.q },
    { key: 'blocked', header: 'Blocked / expired', cell: ({ m, q, total }) => total - q > 0 ? formatQty(m, total - q) : '—', align: 'right', hideBelow: 'md' },
    { key: 'reorder', header: 'Reorder level', cell: ({ m }) => formatQty(m, m.reorderLevel), align: 'right', hideBelow: 'sm' },
    { key: 'lvl', header: 'Level', cell: ({ m, q }) => <div className="ml-auto h-1.5 w-24 overflow-hidden rounded-full bg-slate-100"><div className={cn('h-full rounded-full', q === 0 ? 'bg-red-500' : 'bg-amber-500')} style={{ width: `${Math.min(100, (q / (m.reorderLevel || 1)) * 100)}%` }} /></div>, align: 'right', hideBelow: 'lg' },
    { key: 'act', header: '', align: 'right', cell: ({ m }) => can('purchases') && <Button size="xs" icon={<PackagePlus className="h-3 w-3" />} onClick={() => nav(`/purchases/new?medicine=${m.id}`)}>Reorder</Button> },
  ];
  const mCols: Column<StockMovement>[] = [
    { key: 'at', header: 'Date', cell: (m) => <span className="whitespace-nowrap">{fmtDateTime(m.at)}</span>, sort: (m) => m.at },
    { key: 'med', header: 'Medicine', cell: (m) => <Cell title={medMap.get(m.medicineId)?.name} sub={`Batch ${batchMap.get(m.batchId)?.batchNo ?? '—'}`} /> },
    { key: 'type', header: 'Type', cell: (m) => <Badge tone={m.qty > 0 ? 'success' : m.qty < 0 ? (m.type === 'sale' ? 'info' : 'danger') : 'neutral'}>{titleCase(m.type)}</Badge> },
    { key: 'qty', header: 'Change', cell: (m) => <span className={m.qty > 0 ? 'text-emerald-700' : m.qty < 0 ? 'text-red-600' : 'text-slate-400'}>{m.qty > 0 ? '+' : ''}{m.qty}</span>, align: 'right' },
    { key: 'bal', header: 'Balance', cell: (m) => m.balance, align: 'right', hideBelow: 'sm' },
    { key: 'ref', header: 'Reference', cell: (m) => <Cell title={<span className="font-normal">{m.ref ?? '—'}</span>} sub={m.note} />, hideBelow: 'md' },
    { key: 'by', header: 'By', cell: (m) => <span className="block max-w-[120px] truncate">{m.by}</span>, hideBelow: 'lg' },
  ];

  const setTab = (t: Tab) => { setQ(''); setParams({ tab: t }, { replace: true }); };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Inventory"
        description="Batch-wise stock with FEFO ordering, adjustments and full movement history."
        actions={<Button icon={<Download className="h-3.5 w-3.5" />} onClick={() => downloadCSV('inventory-batches', batchRows.map((b) => { const m = medMap.get(b.medicineId); return { Medicine: m?.name, Batch: b.batchNo, Expiry: b.expiryDate, QtyUnits: b.quantity, Qty: formatQty(m, b.quantity), CostPerStrip: b.purchasePrice, MRP: b.mrp, Value: batchValue(b, m), Status: b.status }; }))}>Export</Button>}
      />
      <StatStrip loading={loading} items={[
        { label: 'Active batches', value: live.length },
        { label: 'Stock value (cost)', value: compactMoney(cost) },
        { label: 'Stock value (MRP)', value: compactMoney(mrpVal) },
        { label: 'Potential margin', value: compactMoney(mrpVal / 1.12 - cost), hint: 'approx., excl. GST' },
        { label: 'Low stock items', value: lowRows.length, tone: lowRows.length ? 'warning' : 'default' },
        { label: 'Quarantined', value: batches.filter((b) => b.status === 'quarantined').length, tone: 'warning' },
      ]} />
      <Panel>
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
          <Tabs value={tab} onChange={setTab} tabs={[{ value: 'batches', label: 'Batches' }, { value: 'low', label: 'Low stock', count: lowRows.length }, { value: 'movements', label: 'Movement history' }]} />
        </div>
        <Toolbar>
          <SearchInput value={q} onChange={setQ} placeholder={tab === 'movements' ? 'Medicine, batch or reference…' : 'Medicine or batch…'} />
          {tab === 'batches' && (
            <>
              <Select className="w-36" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="active">In stock</option><option value="quarantined">Quarantined</option><option value="returned">Returned</option><option value="written_off">Written off</option><option value="all">All batches</option></Select>
              <Select className="w-40" value={band} onChange={(e) => setBand(e.target.value)} aria-label="Expiry"><option value="">Any expiry</option><option value="expired">Expired</option><option value="d30">Within 30 days</option><option value="d60">31–60 days</option><option value="d90">61–90 days</option><option value="ok">Beyond 90 days</option></Select>
            </>
          )}
          {tab === 'movements' && (
            <Select className="w-44" value={mvType} onChange={(e) => setMvType(e.target.value)} aria-label="Type"><option value="">All movements</option>{['opening', 'purchase', 'sale', 'sale_return', 'adjustment', 'quarantine', 'supplier_return', 'write_off'].map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}</Select>
          )}
        </Toolbar>
        {tab === 'batches' && <DataTable columns={bCols} rows={batchRows} rowKey={(b) => b.id} loading={loading} defaultSort={{ key: 'exp', dir: 'asc' }} />}
        {tab === 'low' && <DataTable columns={lCols} rows={lowRows} rowKey={(r) => r.m.id} loading={loading} empty={{ title: 'All items above reorder level' }} />}
        {tab === 'movements' && <DataTable columns={mCols} rows={mvRows} rowKey={(m) => m.id} loading={loading} pageSize={15} dense />}
      </Panel>
      <AdjustModal batch={adjust} med={adjust ? medMap.get(adjust.medicineId) : undefined} onClose={() => setAdjust(null)} />
    </div>
  );
}
