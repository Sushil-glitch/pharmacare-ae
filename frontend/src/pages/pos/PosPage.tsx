import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, FileCheck2, FileWarning, Minus, PauseCircle, Plus, ShoppingCart, Trash2, UserPlus, UserRound, X, ListRestart } from 'lucide-react';
import type { Customer, Prescription, SalePayment, Sale } from '@/types';
import { useDb } from '@/store/db';
import { useCart } from '@/features/pos/cartStore';
import { MedicinePicker } from '@/components/common/MedicinePicker';
import { ScheduleBadge } from '@/components/common/status';
import { Alert, Badge, Button, Input, Kbd, Select } from '@/components/ui';
import { PaymentModal } from '@/features/pos/PaymentModal';
import { HeldBillsModal, RxAttachModal, SaleSuccessModal } from '@/features/pos/PosDialogs';
import { CustomerForm } from '@/features/customers/CustomerForm';
import { salesService } from '@/services';
import { errorMessage } from '@/services/client';
import { confirmDialog, toast } from '@/store/ui';
import { useHotkeys } from '@/hooks';
import { allowedUnits, batchBlockReason, calcCart, fefoSort, formatQty, unitLabel } from '@/utils/pharmacy';
import { fmtMonthYear, money } from '@/utils/format';
import { cn } from '@/utils/cn';

export default function PosPage() {
  const medicines = useDb((s) => s.medicines);
  const batches = useDb((s) => s.batches);
  const settings = useDb((s) => s.settings);
  const customers = useDb((s) => s.customers);
  const prescriptions = useDb((s) => s.prescriptions);
  const heldCount = useDb((s) => s.heldBills.length);
  const { cart, addItem, updateLine, removeLine, patch, load, reset } = useCart();

  const searchRef = useRef<HTMLInputElement>(null);
  const custRef = useRef<HTMLInputElement>(null);
  const qtyRefs = useRef(new Map<string, HTMLInputElement>());
  const processing = useRef(false);
  const [paying, setPaying] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [rxOpen, setRxOpen] = useState(false);
  const [heldOpen, setHeldOpen] = useState(false);
  const [custFormOpen, setCustFormOpen] = useState(false);
  const [done, setDone] = useState<Sale | null>(null);

  const totals = useMemo(() => calcCart(cart, medicines, batches, settings), [cart, medicines, batches, settings]);
  const customer = customers.find((c) => c.id === cart.customerId);
  const rx = prescriptions.find((p) => p.id === cart.prescriptionId);
  const rxOk = !totals.rxRequired || rx?.status === 'verified';
  const canPay = cart.lines.length > 0 && !totals.hasErrors && rxOk;

  const focusSearch = () => void setTimeout(() => searchRef.current?.focus(), 20);
  useEffect(() => {
    focusSearch();
  }, []);

  const add = (medicineId: string) => {
    const m = medicines.find((x) => x.id === medicineId)!;
    const key = addItem(m.id, allowedUnits(m, settings).includes('strip') ? 'strip' : allowedUnits(m, settings)[0]);
    setTimeout(() => {
      const el = qtyRefs.current.get(key);
      el?.focus();
      el?.select();
    }, 30);
  };

  const hold = async () => {
    if (!cart.lines.length) return toast.info('Nothing to hold', 'Add items to the bill first.');
    try {
      await salesService.hold(cart, cart.customerName || `Bill · ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`);
      reset();
      toast.success('Bill held', 'Resume it any time from Held bills (F6).');
      focusSearch();
    } catch (e) {
      toast.error('Could not hold bill', errorMessage(e));
    }
  };

  const clear = async () => {
    if (!cart.lines.length && !cart.customerName) return;
    if (await confirmDialog({ title: 'Clear current bill?', message: 'All items and customer details on this bill will be removed.', confirmLabel: 'Clear bill', tone: 'danger' })) {
      reset();
      focusSearch();
    }
  };

  const openPay = () => {
    if (!cart.lines.length) return toast.info('Cart is empty', 'Search or scan a medicine to start billing.');
    if (totals.hasErrors) return toast.error('Fix the highlighted items', totals.lines.find((l) => l.error)?.error);
    if (!rxOk) {
      toast.warning(rx ? 'Prescription awaiting verification' : 'Prescription required', 'Scheduled medicines need a verified prescription.');
      if (!rx) setRxOpen(true);
      return;
    }
    setPaying(true);
  };

  const pay = async (payments: SalePayment[]) => {
    if (processing.current) return; // duplicate-checkout guard
    processing.current = true;
    setSubmitting(true);
    try {
      const sale = await salesService.checkout(cart, payments);
      setPaying(false);
      setDone(sale);
      reset();
    } catch (e) {
      toast.error('Payment failed', errorMessage(e));
    } finally {
      processing.current = false;
      setSubmitting(false);
    }
  };

  const modalOpen = paying || rxOpen || heldOpen || custFormOpen || !!done;
  useHotkeys(
    {
      F2: focusSearch,
      F3: () => custRef.current?.focus(),
      F4: hold,
      F6: () => setHeldOpen(true),
      F9: openPay,
      'ctrl+Enter': openPay,
      'alt+p': () => setRxOpen(true),
      'alt+c': clear,
    },
    !modalOpen,
  );

  const attachRx = (p: Prescription) => {
    patch({ prescriptionId: p.id, doctorName: p.doctorName, customerName: cart.customerName || p.patientName, customerPhone: cart.customerPhone || p.patientPhone || '' });
    if (p.status !== 'verified') toast.warning('Prescription attached', 'It must be verified by a pharmacist before checkout.');
  };

  return (
    <div className="grid min-h-[calc(100vh-5.5rem)] grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_340px]">
      {/* ---------------- Cart ---------------- */}
      <section className="flex min-w-0 flex-col rounded-lg border border-line bg-white">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <MedicinePicker ref={searchRef} onPick={(m) => add(m.id)} className="min-w-0 flex-1 basis-72" size="md" />
          <div className="flex items-center gap-1.5">
            <Button size="md" icon={<PauseCircle className="h-4 w-4" />} onClick={hold}>Hold <Kbd>F4</Kbd></Button>
            <Button size="md" icon={<ListRestart className="h-4 w-4" />} onClick={() => setHeldOpen(true)}>
              Held {heldCount > 0 && <Badge tone="primary">{heldCount}</Badge>}
            </Button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto">
          {cart.lines.length === 0 ? (
            <div className="flex h-full min-h-[320px] flex-col items-center justify-center px-6 text-center">
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-lg bg-primary-50 text-primary"><ShoppingCart className="h-5 w-5" /></div>
              <div className="text-[13px] font-medium">Start a new bill</div>
              <p className="mt-1 max-w-xs text-xs text-slate-500">Search by brand, generic or manufacturer, or scan a barcode. Batches are picked automatically by earliest expiry (FEFO).</p>
            </div>
          ) : (
            <table className="w-full min-w-[760px] border-collapse text-[13px]">
              <thead className="sticky top-0 z-10 bg-slate-50">
                <tr className="border-b border-line text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="w-8 px-3 py-2">#</th>
                  <th className="px-2 py-2">Medicine</th>
                  <th className="w-[148px] px-2 py-2">Batch</th>
                  <th className="w-[112px] px-2 py-2">Unit</th>
                  <th className="w-[104px] px-2 py-2 text-center">Qty</th>
                  <th className="w-[80px] px-2 py-2 text-right">Rate</th>
                  <th className="w-[64px] px-2 py-2 text-right">Disc %</th>
                  <th className="w-[92px] px-2 py-2 text-right">Amount</th>
                  <th className="w-9 px-2 py-2" />
                </tr>
              </thead>
              <tbody>
                <AnimatePresence initial={false}>
                  {totals.lines.map((l, i) => {
                    const m = l.medicine;
                    if (!m) return null;
                    const medBatches = batches.filter((b) => b.medicineId === m.id && b.status === 'active' && b.quantity > 0).sort(fefoSort);
                    return (
                      <motion.tr key={l.line.key} layout initial={{ opacity: 0, backgroundColor: '#f0fdfa' }} animate={{ opacity: 1, backgroundColor: '#ffffff' }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} className={cn('border-b border-line align-top', l.error && '!bg-red-50/50')}>
                        <td className="px-3 py-2.5 text-xs text-slate-400 tabular">{i + 1}</td>
                        <td className="px-2 py-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="truncate font-medium" title={m.name}>{m.name}</span>
                            {m.schedule !== 'OTC' && <ScheduleBadge s={m.schedule} />}
                          </div>
                          <div className="truncate text-[11px] text-slate-500" title={m.genericName}>{m.genericName}</div>
                          {l.error ? (
                            <div className="mt-0.5 flex items-center gap-1 text-[11px] font-medium text-red-600"><AlertTriangle className="h-3 w-3 shrink-0" /><span className="truncate">{l.error}</span></div>
                          ) : (
                            l.allocations.length > 1 && <div className="mt-0.5 truncate text-[11px] text-sky-700">Split: {l.allocations.map((a) => `${a.batchNo} (${a.baseQty})`).join(', ')}</div>
                          )}
                        </td>
                        <td className="px-2 py-2">
                          <Select className="w-full" value={l.line.batchId ?? ''} onChange={(e) => updateLine(l.line.key, { batchId: e.target.value || null })} aria-label="Batch">
                            <option value="">Auto · FEFO</option>
                            {medBatches.map((b) => {
                              const reason = batchBlockReason(b, settings);
                              return (
                                <option key={b.id} value={b.id} disabled={!!reason}>
                                  {b.batchNo} · {fmtMonthYear(b.expiryDate)} · {formatQty(m, b.quantity)}{reason ? ` (${reason})` : ''}
                                </option>
                              );
                            })}
                          </Select>
                          {!l.line.batchId && l.allocations[0] && <div className="mt-0.5 truncate text-[11px] text-slate-500">{l.allocations[0].batchNo} · exp {fmtMonthYear(l.allocations[0].expiryDate)}</div>}
                        </td>
                        <td className="px-2 py-2">
                          <Select value={l.line.unit} onChange={(e) => updateLine(l.line.key, { unit: e.target.value as typeof l.line.unit })} aria-label="Unit">
                            {allowedUnits(m, settings).map((u) => <option key={u} value={u}>{unitLabel(m, u)}</option>)}
                          </Select>
                          <div className="mt-0.5 truncate text-[11px] text-slate-500">{l.baseQty} {m.unitsPerStrip > 1 ? 'tabs' : 'units'}</div>
                        </td>
                        <td className="px-2 py-2">
                          <div className="flex h-8 items-center rounded-md border border-line focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
                            <button type="button" tabIndex={-1} aria-label="Decrease" className="flex h-full w-7 items-center justify-center text-slate-400 hover:text-ink disabled:opacity-30" disabled={l.line.qty <= 1} onClick={() => updateLine(l.line.key, { qty: l.line.qty - 1 })}><Minus className="h-3 w-3" /></button>
                            <input
                              ref={(el) => { if (el) qtyRefs.current.set(l.line.key, el); else qtyRefs.current.delete(l.line.key); }}
                              value={l.line.qty || ''}
                              inputMode="numeric"
                              aria-label="Quantity"
                              onChange={(e) => updateLine(l.line.key, { qty: Math.min(9999, parseInt(e.target.value.replace(/\D/g, '') || '0', 10)) })}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') { e.preventDefault(); focusSearch(); }
                                if (e.key === 'ArrowUp') { e.preventDefault(); updateLine(l.line.key, { qty: l.line.qty + 1 }); }
                                if (e.key === 'ArrowDown') { e.preventDefault(); updateLine(l.line.key, { qty: Math.max(1, l.line.qty - 1) }); }
                                if (e.key === 'Delete') { e.preventDefault(); removeLine(l.line.key); focusSearch(); }
                              }}
                              className="h-full w-full min-w-0 bg-transparent text-center text-[13px] font-medium tabular focus:outline-none"
                            />
                            <button type="button" tabIndex={-1} aria-label="Increase" className="flex h-full w-7 items-center justify-center text-slate-400 hover:text-ink" onClick={() => updateLine(l.line.key, { qty: l.line.qty + 1 })}><Plus className="h-3 w-3" /></button>
                          </div>
                        </td>
                        <td className="px-2 py-2.5 text-right tabular">{money(l.unitPrice)}</td>
                        <td className="px-2 py-2">
                          <input
                            type="number" min={0} max={100} aria-label="Discount percent"
                            value={l.line.discountPct || ''}
                            placeholder="0"
                            onChange={(e) => updateLine(l.line.key, { discountPct: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })}
                            className="h-8 w-full rounded-md border border-line px-2 text-right text-[13px] tabular focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
                          />
                        </td>
                        <td className="px-2 py-2.5 text-right font-medium tabular">{money(l.gross - l.discount)}</td>
                        <td className="px-2 py-2">
                          <Button iconOnly size="sm" variant="ghost" aria-label={`Remove ${m.name}`} icon={<X className="h-3.5 w-3.5" />} onClick={() => { removeLine(l.line.key); focusSearch(); }} />
                        </td>
                      </motion.tr>
                    );
                  })}
                </AnimatePresence>
              </tbody>
            </table>
          )}
        </div>

        <div className="hidden flex-wrap items-center gap-x-4 gap-y-1 border-t border-line bg-slate-50/60 px-3 py-2 text-[11px] text-slate-500 md:flex">
          <span className="flex items-center gap-1"><Kbd>F2</Kbd> Search</span>
          <span className="flex items-center gap-1"><Kbd>↑</Kbd><Kbd>↓</Kbd> Navigate / qty</span>
          <span className="flex items-center gap-1"><Kbd>F3</Kbd> Customer</span>
          <span className="flex items-center gap-1"><Kbd>Alt</Kbd>+<Kbd>P</Kbd> Prescription</span>
          <span className="flex items-center gap-1"><Kbd>F4</Kbd> Hold</span>
          <span className="flex items-center gap-1"><Kbd>F6</Kbd> Held bills</span>
          <span className="flex items-center gap-1"><Kbd>Alt</Kbd>+<Kbd>C</Kbd> Clear</span>
          <span className="flex items-center gap-1"><Kbd>F9</Kbd> Pay</span>
        </div>
      </section>

      {/* ---------------- Side panel ---------------- */}
      <aside className="flex min-w-0 flex-col gap-3">
        <CustomerPanel inputRef={custRef} onCreate={() => setCustFormOpen(true)} customer={customer} />

        {totals.rxRequired && (
          <div className={cn('rounded-lg border p-3', rxOk ? 'border-emerald-200 bg-emerald-50/50' : 'border-amber-200 bg-amber-50/60')}>
            <div className="flex items-start gap-2.5">
              {rxOk ? <FileCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> : <FileWarning className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />}
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-medium">{rx ? (rx.status === 'verified' ? 'Prescription verified' : rx.status === 'pending' ? 'Awaiting pharmacist verification' : 'Prescription rejected') : 'Prescription required'}</div>
                <div className="truncate text-[11px] text-slate-600">{rx ? `${rx.rxNo} · ${rx.doctorName}` : 'Bill contains Schedule H/H1/X medicines'}</div>
              </div>
              <Button size="xs" variant={rx ? 'ghost' : 'primary'} onClick={() => setRxOpen(true)}>{rx ? 'Change' : 'Attach'}</Button>
            </div>
          </div>
        )}

        <div className="rounded-lg border border-line bg-white">
          <div className="space-y-1.5 px-4 py-3 text-[13px]">
            <Row label={`Items (${totals.itemsCount})`} value={money(totals.gross)} />
            <Row label="Item discount" value={`− ${money(totals.itemDiscount)}`} muted />
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500">Bill discount</span>
              <div className="flex items-center gap-1">
                <div className="flex h-7 overflow-hidden rounded-md border border-line text-[11px] font-medium">
                  {(['pct', 'flat'] as const).map((t) => (
                    <button key={t} type="button" onClick={() => patch({ billDiscountType: t })} className={cn('px-2', cart.billDiscountType === t ? 'bg-primary text-white' : 'text-slate-500 hover:bg-slate-50')}>{t === 'pct' ? '%' : '₹'}</button>
                  ))}
                </div>
                <input
                  type="number" min={0} aria-label="Bill discount"
                  value={cart.billDiscountValue || ''} placeholder="0"
                  onChange={(e) => patch({ billDiscountValue: Math.max(0, Number(e.target.value) || 0) })}
                  className="h-7 w-16 rounded-md border border-line px-2 text-right text-[13px] tabular focus:border-primary focus:outline-none"
                />
              </div>
            </div>
            {totals.billDiscount > 0 && <Row label="" value={`− ${money(totals.billDiscount)}`} muted />}
            <div className="my-1 border-t border-dashed border-line" />
            <Row label="Taxable value" value={money(totals.taxable)} muted />
            <Row label="CGST" value={money(totals.cgst)} muted />
            <Row label="SGST" value={money(totals.sgst)} muted />
            <Row label="Round off" value={money(totals.roundOff)} muted />
          </div>
          <div className="flex items-baseline justify-between border-t border-line px-4 py-3">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-500">Total payable</span>
            <motion.span key={totals.total} initial={{ opacity: 0.4, y: -2 }} animate={{ opacity: 1, y: 0 }} className="text-2xl font-semibold tabular">{money(totals.total)}</motion.span>
          </div>
          <div className="grid grid-cols-[auto_1fr] gap-2 border-t border-line p-3">
            <Button size="md" iconOnly variant="secondary" aria-label="Clear bill" title="Clear bill (Alt+C)" icon={<Trash2 className="h-4 w-4" />} onClick={clear} />
            <Button size="md" variant="primary" className="h-11 text-sm" onClick={openPay} disabled={!cart.lines.length}>
              Collect payment <Kbd>F9</Kbd>
            </Button>
          </div>
          {!canPay && cart.lines.length > 0 && (
            <div className="px-3 pb-3">
              <Alert tone="warning">{totals.hasErrors ? 'Resolve stock issues on highlighted items.' : 'Attach a verified prescription to continue.'}</Alert>
            </div>
          )}
        </div>
      </aside>

      <PaymentModal open={paying} onClose={() => { setPaying(false); focusSearch(); }} total={totals.total} customer={customer} onPay={pay} processing={submitting} />
      <RxAttachModal open={rxOpen} onClose={() => setRxOpen(false)} cart={cart} onAttach={attachRx} />
      <HeldBillsModal
        open={heldOpen}
        onClose={() => { setHeldOpen(false); focusSearch(); }}
        onResume={async (c, id) => {
          if (cart.lines.length) await salesService.hold(cart, cart.customerName || 'Swapped bill');
          load(c);
          await salesService.removeHeld(id);
          toast.info('Bill resumed', `${c.lines.length} item(s) restored`);
        }}
      />
      <CustomerForm open={custFormOpen} onClose={() => setCustFormOpen(false)} initialName={cart.customerName} onSaved={(c) => patch({ customerId: c.id, customerName: c.name, customerPhone: c.phone })} />
      <SaleSuccessModal sale={done} onClose={() => { setDone(null); focusSearch(); }} />
    </div>
  );
}

function Row({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className={cn('truncate', muted ? 'text-slate-500' : 'text-ink')}>{label}</span>
      <span className={cn('shrink-0 tabular', muted ? 'text-slate-600' : 'font-medium text-ink')}>{value}</span>
    </div>
  );
}

function CustomerPanel({ customer, inputRef, onCreate }: { customer?: Customer; inputRef: React.RefObject<HTMLInputElement | null>; onCreate: () => void }) {
  const { cart, patch } = useCart();
  const customers = useDb((s) => s.customers);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const matches = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    return customers.filter((c) => c.name.toLowerCase().includes(t) || c.phone.includes(t)).slice(0, 6);
  }, [q, customers]);

  return (
    <div className="rounded-lg border border-line bg-white p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Customer</span>
        <Button size="xs" variant="ghost" icon={<UserPlus className="h-3 w-3" />} onClick={onCreate}>New</Button>
      </div>
      {customer ? (
        <div className="flex items-start gap-2.5 rounded-md bg-slate-50 px-2.5 py-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-100 text-primary-800"><UserRound className="h-4 w-4" /></span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-medium">{customer.name}</div>
            <div className="truncate text-[11px] text-slate-500">{customer.phone}{customer.creditLimit > 0 ? ` · Credit ${money(customer.creditLimit - customer.creditBalance)} avail.` : ''}</div>
          </div>
          <button aria-label="Remove customer" className="rounded p-0.5 text-slate-400 hover:bg-white hover:text-slate-600" onClick={() => patch({ customerId: undefined, customerName: '', customerPhone: '' })}><X className="h-3.5 w-3.5" /></button>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="relative">
            <Input
              ref={inputRef}
              value={q}
              placeholder="Find customer by name or mobile (F3)"
              onChange={(e) => { setQ(e.target.value); setOpen(true); }}
              onFocus={() => setOpen(true)}
              onBlur={() => setTimeout(() => setOpen(false), 120)}
              onKeyDown={(e) => { if (e.key === 'Enter' && matches[0]) { e.preventDefault(); patch({ customerId: matches[0].id, customerName: matches[0].name, customerPhone: matches[0].phone }); setQ(''); } }}
            />
            {open && q && (
              <div className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-md border border-line bg-white shadow-lg">
                {matches.length ? matches.map((c) => (
                  <button key={c.id} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { patch({ customerId: c.id, customerName: c.name, customerPhone: c.phone }); setQ(''); setOpen(false); }} className="flex w-full items-center justify-between gap-2 border-b border-line px-2.5 py-2 text-left last:border-0 hover:bg-slate-50">
                    <span className="truncate text-[13px]">{c.name}</span>
                    <span className="shrink-0 text-[11px] text-slate-500 tabular">{c.phone}</span>
                  </button>
                )) : <div className="px-3 py-3 text-xs text-slate-500">No match — enter walk-in details below.</div>}
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Input placeholder="Walk-in name" value={cart.customerName} onChange={(e) => patch({ customerName: e.target.value })} aria-label="Customer name" />
            <Input placeholder="Mobile" inputMode="numeric" maxLength={10} value={cart.customerPhone} onChange={(e) => patch({ customerPhone: e.target.value.replace(/\D/g, '') })} aria-label="Customer mobile" />
          </div>
        </div>
      )}
      <Input className="mt-2" placeholder="Doctor name (optional)" value={cart.doctorName} onChange={(e) => patch({ doctorName: e.target.value })} aria-label="Doctor name" />
    </div>
  );
}
