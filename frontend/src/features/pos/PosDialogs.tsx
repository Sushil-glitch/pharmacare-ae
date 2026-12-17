import { useMemo, useState } from 'react';
import { CheckCircle2, FilePlus2, Printer, RotateCcw, Trash2 } from 'lucide-react';
import type { CartState, Prescription, Sale } from '@/types';
import { useDb } from '@/store/db';
import { Badge, Button, EmptyState, Kbd, Modal, SearchInput } from '@/components/ui';
import { RxStatusBadge } from '@/components/common/status';
import { PrescriptionForm } from '@/features/prescriptions/PrescriptionForm';
import { printInvoice } from '@/features/invoice/Invoice';
import { fmtDate, fmtDateTime, money } from '@/utils/format';
import { cn } from '@/utils/cn';
import { useHotkeys } from '@/hooks';

export function RxAttachModal({ open, onClose, cart, onAttach }: { open: boolean; onClose: () => void; cart: CartState; onAttach: (p: Prescription) => void }) {
  const prescriptions = useDb((s) => s.prescriptions);
  const [q, setQ] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return prescriptions
      .filter((p) => p.status !== 'rejected')
      .filter((p) => !t || [p.patientName, p.doctorName, p.rxNo, p.patientPhone ?? ''].some((x) => x.toLowerCase().includes(t)))
      .sort((a, b) => Number(b.patientPhone === cart.customerPhone && !!cart.customerPhone) - Number(a.patientPhone === cart.customerPhone && !!cart.customerPhone) || b.createdAt.localeCompare(a.createdAt))
      .slice(0, 30);
  }, [prescriptions, q, cart.customerPhone]);

  return (
    <>
      <Modal
        open={open && !formOpen}
        onClose={onClose}
        size="lg"
        title="Attach prescription"
        description="Scheduled (H / H1 / X) medicines need a pharmacist-verified prescription."
        footer={
          <>
            <Button onClick={onClose}>Close</Button>
            <Button variant="primary" icon={<FilePlus2 className="h-3.5 w-3.5" />} onClick={() => setFormOpen(true)}>Record new</Button>
          </>
        }
      >
        <SearchInput value={q} onChange={setQ} placeholder="Search patient, doctor or Rx no…" className="mb-3 sm:w-full" autoFocus />
        {list.length === 0 ? (
          <EmptyState title="No prescriptions found" description="Record a new prescription for this patient." />
        ) : (
          <div className="divide-y divide-line rounded-md border border-line">
            {list.map((p) => (
              <div key={p.id} className={cn('flex items-center gap-3 px-3 py-2.5', p.id === cart.prescriptionId && 'bg-primary-50/50')}>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[13px] font-medium">{p.patientName}</span>
                    <span className="shrink-0 text-[11px] text-slate-400">{p.rxNo}</span>
                  </div>
                  <div className="truncate text-[11px] text-slate-500">{p.doctorName} · {p.doctorRegNo} · issued {fmtDate(p.issuedOn)}</div>
                </div>
                {RxStatusBadge(p.status)}
                <Button size="xs" variant={p.status === 'verified' ? 'primary' : 'secondary'} disabled={p.id === cart.prescriptionId} onClick={() => { onAttach(p); onClose(); }}>
                  {p.id === cart.prescriptionId ? 'Attached' : 'Attach'}
                </Button>
              </div>
            ))}
          </div>
        )}
      </Modal>
      <PrescriptionForm
        open={formOpen}
        onClose={() => setFormOpen(false)}
        defaults={{ patientName: cart.customerName, patientPhone: cart.customerPhone, doctorName: cart.doctorName }}
        onSaved={(p) => { onAttach(p); onClose(); }}
      />
    </>
  );
}

export function HeldBillsModal({ open, onClose, onResume }: { open: boolean; onClose: () => void; onResume: (c: CartState, id: string) => void }) {
  const held = useDb((s) => s.heldBills);
  const remove = useDb((s) => s.removeHeldBill);
  return (
    <Modal open={open} onClose={onClose} title="Held bills" description="Resume a parked bill. Stock is re-validated on resume." size="md">
      {held.length === 0 ? (
        <EmptyState title="No held bills" description="Press F4 on the billing screen to park the current bill." />
      ) : (
        <div className="divide-y divide-line rounded-md border border-line">
          {held.map((h) => (
            <div key={h.id} className="flex items-center gap-3 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium">{h.label}</div>
                <div className="truncate text-[11px] text-slate-500">{h.cart.lines.length} item(s) · {h.cart.customerName || 'Walk-in'} · {fmtDateTime(h.createdAt)}</div>
              </div>
              <Button size="xs" iconOnly variant="ghost" aria-label="Discard held bill" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => remove(h.id)} />
              <Button size="xs" variant="primary" icon={<RotateCcw className="h-3 w-3" />} onClick={() => { onResume(h.cart, h.id); onClose(); }}>Resume</Button>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

export function SaleSuccessModal({ sale, onClose }: { sale: Sale | null; onClose: () => void }) {
  const settings = useDb((s) => s.settings);
  useHotkeys({ F7: () => sale && printInvoice(sale, settings, 'a4'), F8: () => sale && printInvoice(sale, settings, 'thermal') }, !!sale);
  return (
    <Modal
      open={!!sale}
      onClose={onClose}
      size="sm"
      title="Sale completed"
      footer={
        <Button variant="primary" size="md" className="w-full" onClick={onClose} data-autofocus>
          New bill <Kbd>Enter</Kbd>
        </Button>
      }
    >
      {sale && (
        <div className="text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
          <div className="mt-2 text-2xl font-semibold tabular">{money(sale.total)}</div>
          <div className="mt-1 text-xs text-slate-500">Invoice <b className="text-ink">{sale.invoiceNo}</b> · {sale.customerName}</div>
          <div className="mt-2 flex flex-wrap justify-center gap-1">
            {sale.payments.map((p, i) => <Badge key={i} tone="primary">{p.mode.toUpperCase()} {money(p.amount)}</Badge>)}
            {sale.change > 0 && <Badge tone="success">Change {money(sale.change)}</Badge>}
          </div>
          <div className="mt-5 grid grid-cols-2 gap-2">
            <Button icon={<Printer className="h-3.5 w-3.5" />} onClick={() => printInvoice(sale, settings, 'a4')}>A4 / PDF <Kbd>F7</Kbd></Button>
            <Button icon={<Printer className="h-3.5 w-3.5" />} onClick={() => printInvoice(sale, settings, 'thermal')}>80mm <Kbd>F8</Kbd></Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
