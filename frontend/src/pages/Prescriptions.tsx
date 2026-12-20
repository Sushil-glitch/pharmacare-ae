import { useMemo, useState } from 'react';
import { Check, FileText, ImageOff, Pencil, Trash2, Upload, X } from 'lucide-react';
import type { Prescription } from '@/types';
import { useDb } from '@/store/db';
import { usePageLoad, usePermissions } from '@/hooks';
import { Alert, Button, Cell, DataTable, DescList, Drawer, Field, PageHeader, Panel, SearchInput, Tabs, Textarea, Toolbar, type Column } from '@/components/ui';
import { RxStatusBadge } from '@/components/common/status';
import { PrescriptionForm } from '@/features/prescriptions/PrescriptionForm';
import { prescriptionService, rxImageStore } from '@/services';
import { errorMessage } from '@/services/client';
import { confirmDialog, toast } from '@/store/ui';
import { fmtDate, fmtDateTime } from '@/utils/format';
import { daysUntil } from '@/utils/date';

type Tab = 'pending' | 'verified' | 'rejected' | 'all';

export default function Prescriptions() {
  const loading = usePageLoad();
  const { can } = usePermissions();
  const prescriptions = useDb((s) => s.prescriptions);
  const sales = useDb((s) => s.sales);
  const [tab, setTab] = useState<Tab>('pending');
  const [q, setQ] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [edit, setEdit] = useState<Prescription | null>(null);
  const [viewId, setViewId] = useState<string | null>(null);
  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState<'verified' | 'rejected' | null>(null);
  const view = prescriptions.find((p) => p.id === viewId);

  const count = (s: Tab) => (s === 'all' ? prescriptions.length : prescriptions.filter((p) => p.status === s).length);
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return prescriptions.filter((p) => (tab === 'all' || p.status === tab) && (!t || [p.rxNo, p.patientName, p.doctorName, p.doctorRegNo, p.patientPhone ?? ''].some((x) => x.toLowerCase().includes(t))));
  }, [prescriptions, tab, q]);

  const decide = async (status: 'verified' | 'rejected') => {
    if (!view) return;
    if (status === 'rejected' && !remarks.trim()) return toast.error('Add a reason', 'Remarks are required to reject a prescription.');
    setBusy(status);
    try {
      await prescriptionService.decide(view.id, status, remarks.trim() || undefined);
      toast.success(status === 'verified' ? 'Prescription verified' : 'Prescription rejected', view.rxNo);
      setRemarks('');
    } catch (e) {
      toast.error('Action failed', errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const cols: Column<Prescription>[] = [
    { key: 'rx', header: 'Rx no.', cell: (p) => <Cell title={p.rxNo} sub={fmtDateTime(p.createdAt)} />, sort: (p) => p.createdAt },
    { key: 'patient', header: 'Patient', cell: (p) => <Cell title={p.patientName} sub={[p.patientAge ? `${p.patientAge} yrs` : '', p.patientPhone].filter(Boolean).join(' · ')} />, sort: (p) => p.patientName },
    { key: 'doctor', header: 'Doctor', cell: (p) => <Cell title={<span className="font-normal">{p.doctorName}</span>} sub={`${p.doctorRegNo}${p.clinic ? ` · ${p.clinic}` : ''}`} />, hideBelow: 'md' },
    { key: 'issued', header: 'Issued', cell: (p) => fmtDate(p.issuedOn), hideBelow: 'lg', sort: (p) => p.issuedOn },
    { key: 'bills', header: 'Invoices', cell: (p) => p.saleIds.length || '—', align: 'right', hideBelow: 'sm' },
    { key: 'status', header: 'Status', cell: (p) => RxStatusBadge(p.status) },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Prescriptions"
        description="Upload, review and verify prescriptions for Schedule H, H1 and X medicines."
        actions={<Button variant="primary" icon={<Upload className="h-3.5 w-3.5" />} onClick={() => { setEdit(null); setFormOpen(true); }}>Upload prescription</Button>}
      />
      <Panel>
        <div className="border-b border-line px-3 py-2">
          <Tabs value={tab} onChange={setTab} tabs={(['pending', 'verified', 'rejected', 'all'] as Tab[]).map((t) => ({ value: t, label: t === 'all' ? 'All' : t[0].toUpperCase() + t.slice(1), count: count(t) }))} />
        </div>
        <Toolbar><SearchInput value={q} onChange={setQ} placeholder="Rx no., patient, doctor…" /></Toolbar>
        <DataTable columns={cols} rows={rows} rowKey={(p) => p.id} loading={loading} onRowClick={(p) => { setViewId(p.id); setRemarks(''); }} defaultSort={{ key: 'rx', dir: 'desc' }} empty={{ title: tab === 'pending' ? 'No prescriptions awaiting review' : 'No prescriptions found', icon: <FileText className="h-5 w-5" /> }} />
      </Panel>

      <Drawer
        open={!!view}
        onClose={() => setViewId(null)}
        size="lg"
        title={view ? `${view.rxNo} · ${view.patientName}` : ''}
        description={view ? `Uploaded ${fmtDateTime(view.createdAt)}` : ''}
        footer={view && (
          <>
            {view.status === 'pending' && <Button icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => { setEdit(view); setFormOpen(true); }}>Edit</Button>}
            {view.saleIds.length === 0 && <Button variant="ghost" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={async () => {
              if (!(await confirmDialog({ title: `Delete ${view.rxNo}?`, confirmLabel: 'Delete', tone: 'danger' }))) return;
              try { await prescriptionService.remove(view.id); setViewId(null); toast.success('Prescription deleted'); } catch (e) { toast.error('Cannot delete', errorMessage(e)); }
            }}>Delete</Button>}
          </>
        )}
      >
        {view && (() => {
          const fileSrc = view.fileUrl ?? rxImageStore.get(view.id);
          const isImg = !!fileSrc && (fileSrc.startsWith('data:image') || /\.(png|jpe?g|webp|gif)$/i.test(fileSrc));
          const isPdf = !!fileSrc && (fileSrc.startsWith('data:application/pdf') || /\.pdf$/i.test(view.fileName ?? fileSrc));
          return (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-[240px_1fr]">
            <div className="overflow-hidden rounded-md border border-line bg-slate-50">
              {isImg ? (
                <a href={fileSrc} target="_blank" rel="noreferrer"><img src={fileSrc} alt="Prescription" className="h-72 w-full object-contain" /></a>
              ) : isPdf ? (
                <div className="flex h-72 flex-col items-center justify-center gap-3 px-4 text-center text-xs text-slate-600">
                  <FileText className="h-8 w-8 text-primary" />
                  <span className="max-w-full truncate font-medium text-ink">{view.fileName ?? 'prescription.pdf'}</span>
                  <a
                    href={fileSrc}
                    download={view.fileName ?? 'prescription.pdf'}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-8 items-center rounded-md bg-primary px-3 text-xs font-medium text-white hover:bg-primary-800"
                  >
                    Download / View PDF
                  </a>
                </div>
              ) : (
                <div className="flex h-72 flex-col items-center justify-center gap-2 px-4 text-center text-xs text-slate-500">
                  <ImageOff className="h-6 w-6" />
                  <span>{view.fileName ?? 'No file attached'}</span>
                </div>
              )}
            </div>
            <div className="min-w-0 space-y-4">
              <div className="flex items-center gap-2">{RxStatusBadge(view.status)}{daysUntil(view.issuedOn) < -180 && <span className="text-[11px] text-amber-700">Issued over 6 months ago</span>}</div>
              <DescList items={[
                { label: 'Patient', value: `${view.patientName}${view.patientAge ? `, ${view.patientAge} yrs` : ''}` },
                { label: 'Mobile', value: view.patientPhone },
                { label: 'Doctor', value: view.doctorName },
                { label: 'Registration no.', value: view.doctorRegNo },
                { label: 'Clinic', value: view.clinic },
                { label: 'Issued on', value: fmtDate(view.issuedOn) },
                { label: 'Notes', value: view.notes },
                { label: 'Linked invoices', value: view.saleIds.map((id) => sales.find((s) => s.id === id)?.invoiceNo).filter(Boolean).join(', ') },
              ]} />
              {view.status !== 'pending' && (
                <Alert tone={view.status === 'verified' ? 'success' : 'danger'} title={`${view.status === 'verified' ? 'Verified' : 'Rejected'} by ${view.verifiedBy}`}>
                  {fmtDateTime(view.verifiedAt)}{view.remarks ? ` — ${view.remarks}` : ''}
                </Alert>
              )}
              {view.status === 'pending' && (can('prescriptions.verify') ? (
                <div className="space-y-2 rounded-md border border-line p-3">
                  <div className="text-[13px] font-medium">Pharmacist review</div>
                  <p className="text-xs text-slate-500">Check doctor registration, date validity, patient details and dosage before approving.</p>
                  <Field label="Remarks"><Textarea rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Required when rejecting" /></Field>
                  <div className="flex justify-end gap-2">
                    <Button variant="danger" icon={<X className="h-3.5 w-3.5" />} loading={busy === 'rejected'} disabled={!!busy} onClick={() => decide('rejected')}>Reject</Button>
                    <Button variant="primary" icon={<Check className="h-3.5 w-3.5" />} loading={busy === 'verified'} disabled={!!busy} onClick={() => decide('verified')}>Verify</Button>
                  </div>
                </div>
              ) : (
                <Alert tone="info">Awaiting review by a pharmacist. Your role can upload but not verify prescriptions.</Alert>
              ))}
            </div>
          </div>
          );
        })()}
      </Drawer>
      <PrescriptionForm open={formOpen} onClose={() => setFormOpen(false)} rx={edit} />
    </div>
  );
}
