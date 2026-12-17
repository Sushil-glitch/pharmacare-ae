import { useEffect, useState } from 'react';
import { Alert, Button, Field, Input, Modal, Select } from '@/components/ui';
import { purchaseService } from '@/services';
import { errorMessage } from '@/services/client';
import { toast } from '@/store/ui';
import { money } from '@/utils/format';
import { today } from '@/utils/date';

/** Record a payment to a supplier — against one purchase or across oldest dues. */
export function SupplierPayModal({ open, onClose, supplierId, purchaseId, due, title }: { open: boolean; onClose: () => void; supplierId: string; purchaseId?: string; due: number; title: string }) {
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<'bank' | 'upi' | 'cash' | 'card'>('bank');
  const [ref, setRef] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setAmount(String(due)); setRef(''); setErr(''); } }, [open, due]);
  const submit = async () => {
    const n = Number(amount);
    if (!n || n <= 0) return setErr('Enter a valid amount');
    if (n > due + 0.005) return setErr(`Amount exceeds outstanding ${money(due)}`);
    setBusy(true);
    try {
      await purchaseService.pay({ supplierId, purchaseId, amount: n, mode, reference: ref || undefined, date: today() });
      toast.success('Payment recorded', money(n));
      onClose();
    } catch (e) { setErr(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} size="sm" title="Record payment" description={title} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={submit}>Save payment</Button></>}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="flex justify-between rounded-md bg-slate-50 px-3 py-2 text-xs"><span className="text-slate-500">Outstanding</span><b className="tabular">{money(due)}</b></div>
        <Field label="Amount (₹)"><Input type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Mode"><Select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}><option value="bank">Bank / NEFT</option><option value="upi">UPI</option><option value="cash">Cash</option><option value="card">Card</option></Select></Field>
          <Field label="Reference"><Input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="UTR / cheque no." /></Field>
        </div>
        {err && <Alert tone="danger">{err}</Alert>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
