import { useEffect, useMemo, useRef, useState } from 'react';
import { Banknote, CreditCard, Plus, QrCode, Split, Trash2, Wallet } from 'lucide-react';
import type { Customer, PaymentMode, SalePayment } from '@/types';
import { Alert, Button, Field, Input, Modal, Select } from '@/components/ui';
import { money, round2 } from '@/utils/format';
import { cn } from '@/utils/cn';

type Mode = 'cash' | 'upi' | 'card' | 'split' | 'credit';
const modes: { value: Mode; label: string; icon: typeof Banknote }[] = [
  { value: 'cash', label: 'Cash', icon: Banknote },
  { value: 'upi', label: 'UPI', icon: QrCode },
  { value: 'card', label: 'Card', icon: CreditCard },
  { value: 'split', label: 'Split', icon: Split },
  { value: 'credit', label: 'Credit', icon: Wallet },
];

/** Deterministic pseudo-QR so the mock UPI screen looks real without a dependency. */
function MockQr({ seed }: { seed: string }) {
  const cells = useMemo(() => {
    let h = 0;
    for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return Array.from({ length: 21 * 21 }, (_, i) => {
      const x = i % 21, y = Math.floor(i / 21);
      const finder = (a: number, b: number) => x >= a && x < a + 7 && y >= b && y < b + 7 && (x === a || x === a + 6 || y === b || y === b + 6 || (x >= a + 2 && x <= a + 4 && y >= b + 2 && y <= b + 4));
      if (finder(0, 0) || finder(14, 0) || finder(0, 14)) return true;
      if ((x < 8 && y < 8) || (x > 12 && y < 8) || (x < 8 && y > 12)) return false;
      h = (h * 1103515245 + 12345) >>> 0;
      return (h >> 16) % 2 === 0;
    });
  }, [seed]);
  return (
    <svg viewBox="0 0 21 21" className="h-36 w-36" shapeRendering="crispEdges" aria-label="UPI QR (mock)">
      <rect width="21" height="21" fill="#fff" />
      {cells.map((on, i) => on && <rect key={i} x={i % 21} y={Math.floor(i / 21)} width="1" height="1" fill="#0F172A" />)}
    </svg>
  );
}

export function PaymentModal({ open, onClose, total, customer, onPay, processing }: { open: boolean; onClose: () => void; total: number; customer?: Customer; onPay: (p: SalePayment[]) => void; processing: boolean }) {
  const [mode, setMode] = useState<Mode>('cash');
  const [tendered, setTendered] = useState('');
  const [upiRef, setUpiRef] = useState('');
  const [card, setCard] = useState('');
  const [split, setSplit] = useState<{ mode: Exclude<PaymentMode, 'credit'>; amount: string }[]>([]);
  const [error, setError] = useState('');
  const firstRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setMode('cash');
    setTendered(String(total));
    setUpiRef(`UPI${Date.now().toString().slice(-10)}`);
    setCard('');
    setSplit([{ mode: 'cash', amount: String(Math.floor(total / 2)) }, { mode: 'upi', amount: String(total - Math.floor(total / 2)) }]);
    setError('');
  }, [open, total]);

  useEffect(() => {
    setError('');
    setTimeout(() => firstRef.current?.select(), 40);
  }, [mode]);

  const creditAvail = customer ? round2(customer.creditLimit - customer.creditBalance) : 0;
  const tenderedN = Number(tendered) || 0;
  const splitTotal = round2(split.reduce((a, s) => a + (Number(s.amount) || 0), 0));

  const build = (): SalePayment[] | string => {
    switch (mode) {
      case 'cash':
        if (tenderedN < total) return `Tendered amount is less than ${money(total)}`;
        return [{ mode: 'cash', amount: tenderedN }];
      case 'upi':
        if (upiRef.trim().length < 6) return 'Enter the UPI transaction reference';
        return [{ mode: 'upi', amount: total, reference: upiRef.trim() }];
      case 'card':
        if (!/^\d{4}$/.test(card)) return 'Enter the last 4 digits of the card';
        return [{ mode: 'card', amount: total, reference: `XXXX${card}` }];
      case 'credit':
        if (!customer) return 'Select a registered customer to bill on credit';
        if (customer.creditLimit <= 0) return 'Credit is not enabled for this customer';
        if (total > creditAvail) return `Credit limit exceeded. Available ${money(creditAvail)}`;
        return [{ mode: 'credit', amount: total }];
      case 'split': {
        const rows = split.map((s) => ({ mode: s.mode, amount: Number(s.amount) || 0 })).filter((s) => s.amount > 0);
        if (rows.length < 2) return 'Add at least two payment modes';
        if (Math.abs(splitTotal - total) > 0.005) return `Split total ${money(splitTotal)} must equal ${money(total)}`;
        return rows;
      }
    }
  };

  const submit = () => {
    if (processing) return;
    const r = build();
    if (typeof r === 'string') return setError(r);
    onPay(r);
  };

  return (
    <Modal
      open={open}
      onClose={() => !processing && onClose()}
      size="md"
      title="Collect payment"
      description="Mock payments — no gateway or card terminal is contacted."
      footer={
        <>
          <Button onClick={onClose} disabled={processing}>Cancel</Button>
          <Button variant="primary" size="md" loading={processing} onClick={submit}>
            Complete sale · {money(total)}
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="mb-4 flex items-baseline justify-between rounded-lg bg-slate-50 px-4 py-3">
          <span className="text-xs font-medium uppercase tracking-wide text-slate-500">Amount payable</span>
          <span className="text-2xl font-semibold tabular text-ink">{money(total)}</span>
        </div>
        <div className="mb-4 grid grid-cols-5 gap-1.5">
          {modes.map((m) => (
            <button
              type="button"
              key={m.value}
              onClick={() => setMode(m.value)}
              className={cn('flex h-14 flex-col items-center justify-center gap-1 rounded-md border text-xs font-medium transition-colors', mode === m.value ? 'border-primary bg-primary-50 text-primary-800' : 'border-line text-slate-600 hover:bg-slate-50')}
            >
              <m.icon className="h-4 w-4" />
              {m.label}
            </button>
          ))}
        </div>

        {mode === 'cash' && (
          <div className="space-y-3">
            <Field label="Cash tendered (₹)">
              <Input ref={firstRef} type="number" min={0} step="1" value={tendered} onChange={(e) => setTendered(e.target.value)} className="h-10 text-base" />
            </Field>
            <div className="flex flex-wrap gap-1.5">
              {[total, Math.ceil(total / 100) * 100, Math.ceil(total / 500) * 500, 2000].filter((v, i, a) => v >= total && a.indexOf(v) === i).map((v) => (
                <Button key={v} size="xs" onClick={() => setTendered(String(v))}>{money(v)}</Button>
              ))}
            </div>
            <div className="flex items-center justify-between rounded-md border border-line px-3 py-2">
              <span className="text-xs text-slate-500">Change to return</span>
              <span className={cn('text-base font-semibold tabular', tenderedN >= total ? 'text-emerald-700' : 'text-slate-400')}>{money(Math.max(0, tenderedN - total))}</span>
            </div>
          </div>
        )}

        {mode === 'upi' && (
          <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
            <div className="rounded-md border border-line p-2"><MockQr seed={upiRef + total} /></div>
            <div className="w-full min-w-0 flex-1 space-y-3">
              <Alert tone="info">Ask the customer to scan and pay {money(total)}. Confirm the reference from your UPI app.</Alert>
              <Field label="UPI transaction reference"><Input ref={firstRef} value={upiRef} onChange={(e) => setUpiRef(e.target.value)} /></Field>
            </div>
          </div>
        )}

        {mode === 'card' && (
          <div className="space-y-3">
            <Alert tone="info">Swipe or tap on the card terminal, then record the last four digits for reference.</Alert>
            <Field label="Card last 4 digits"><Input ref={firstRef} inputMode="numeric" maxLength={4} value={card} onChange={(e) => setCard(e.target.value.replace(/\D/g, ''))} placeholder="1234" /></Field>
          </div>
        )}

        {mode === 'credit' && (
          <div className="space-y-2">
            {customer ? (
              <div className="grid grid-cols-3 gap-2 text-center">
                {[['Limit', customer.creditLimit], ['Outstanding', customer.creditBalance], ['Available', creditAvail]].map(([k, v]) => (
                  <div key={k} className="rounded-md border border-line px-2 py-2">
                    <div className="text-[11px] text-slate-500">{k}</div>
                    <div className="truncate text-[13px] font-semibold tabular">{money(Number(v))}</div>
                  </div>
                ))}
              </div>
            ) : (
              <Alert tone="warning">Credit sales need a registered customer. Select one in the customer panel.</Alert>
            )}
          </div>
        )}

        {mode === 'split' && (
          <div className="space-y-2">
            {split.map((s, i) => (
              <div key={i} className="grid grid-cols-[120px_1fr_32px] gap-2">
                <Select value={s.mode} onChange={(e) => setSplit(split.map((x, k) => (k === i ? { ...x, mode: e.target.value as typeof s.mode } : x)))} aria-label="Payment mode">
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="card">Card</option>
                </Select>
                <Input ref={i === 0 ? firstRef : undefined} type="number" min={0} value={s.amount} onChange={(e) => setSplit(split.map((x, k) => (k === i ? { ...x, amount: e.target.value } : x)))} aria-label="Amount" />
                <Button iconOnly variant="ghost" aria-label="Remove" disabled={split.length <= 2} icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => setSplit(split.filter((_, k) => k !== i))} />
              </div>
            ))}
            <div className="flex items-center justify-between pt-1">
              <Button size="xs" variant="ghost" icon={<Plus className="h-3 w-3" />} onClick={() => setSplit([...split, { mode: 'card', amount: String(Math.max(0, round2(total - splitTotal))) }])} disabled={split.length >= 3}>Add mode</Button>
              <span className={cn('text-xs tabular', Math.abs(splitTotal - total) < 0.01 ? 'text-emerald-700' : 'text-amber-700')}>
                {Math.abs(splitTotal - total) < 0.01 ? 'Balanced' : `${splitTotal < total ? 'Remaining' : 'Excess'} ${money(Math.abs(total - splitTotal))}`}
              </span>
            </div>
          </div>
        )}
        {error && <div className="mt-3"><Alert tone="danger">{error}</Alert></div>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
