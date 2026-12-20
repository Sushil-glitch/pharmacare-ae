import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { FileImage, Upload, X } from 'lucide-react';
import type { Prescription } from '@/types';
import { Button, Field, Input, Modal, Textarea } from '@/components/ui';
import { prescriptionService, rxImageStore } from '@/services';
import { errorMessage } from '@/services/client';
import { toast } from '@/store/ui';
import { usePermissions } from '@/hooks';
import { today } from '@/utils/date';

const schema = z.object({
  patientName: z.string().trim().min(2, 'Patient name is required'),
  patientAge: z.union([z.nan(), z.number().int('Whole years').min(0).max(120, 'Invalid age')]).optional(),
  patientPhone: z.union([z.literal(''), z.string().regex(/^[6-9]\d{9}$/, 'Invalid mobile')]),
  doctorName: z.string().trim().min(3, 'Doctor name is required'),
  doctorRegNo: z.string().trim().min(3, 'Registration number is required'),
  clinic: z.string().trim().optional(),
  issuedOn: z.string().min(1, 'Required').refine((d) => d <= today(), 'Cannot be a future date'),
  notes: z.string().max(300).optional(),
});
type F = z.infer<typeof schema>;

export function PrescriptionForm({ open, onClose, rx, defaults, onSaved }: { open: boolean; onClose: () => void; rx?: Prescription | null; defaults?: Partial<F>; onSaved?: (p: Prescription) => void }) {
  const { can } = usePermissions();
  const [file, setFile] = useState<{ name: string; url: string } | null>(null);
  const [fileErr, setFileErr] = useState('');
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<F>({ resolver: zodResolver(schema) });
  useEffect(() => {
    if (!open) return;
    reset({ patientName: rx?.patientName ?? defaults?.patientName ?? '', patientAge: rx?.patientAge, patientPhone: rx?.patientPhone ?? defaults?.patientPhone ?? '', doctorName: rx?.doctorName ?? defaults?.doctorName ?? '', doctorRegNo: rx?.doctorRegNo ?? '', clinic: rx?.clinic ?? '', issuedOn: rx?.issuedOn ?? today(), notes: rx?.notes ?? '' });
    setFile(
      rx
        ? (rx.fileUrl ?? rxImageStore.get(rx.id))
          ? { name: rx.fileName ?? 'prescription', url: (rx.fileUrl ?? rxImageStore.get(rx.id))! }
          : null
        : null,
    );
    setFileErr('');
  }, [open, rx, reset, defaults?.patientName, defaults?.patientPhone, defaults?.doctorName]);

  const onFile = (f?: File) => {
    setFileErr('');
    if (!f) return;
    if (!/^image\/|application\/pdf/.test(f.type)) return setFileErr('Upload an image or PDF');
    if (f.size > 5 * 1024 * 1024) return setFileErr('File must be under 5 MB');
    const r = new FileReader();
    r.onload = () => setFile({ name: f.name, url: String(r.result) });
    r.readAsDataURL(f);
  };

  const save = (verify: boolean) =>
    handleSubmit(async (v) => {
      if (!file && !rx?.fileName) return setFileErr('Upload the prescription image or PDF');
      try {
        const p = await prescriptionService.save({
          ...v,
          patientAge: Number.isFinite(v.patientAge) ? v.patientAge : undefined,
          patientPhone: v.patientPhone || undefined,
          fileName: file?.name ?? rx?.fileName,
          fileUrl: file?.url ?? rx?.fileUrl,
          id: rx?.id,
        });
        if (file) rxImageStore.set(p.id, file.url);
        if (verify) await prescriptionService.decide(p.id, 'verified', 'Verified at counter');
        toast.success(verify ? 'Prescription verified' : 'Prescription saved', verify ? p.rxNo : `${p.rxNo} is awaiting pharmacist verification`);
        onSaved?.({ ...p, status: verify ? 'verified' : p.status });
        onClose();
      } catch (e) {
        toast.error('Could not save prescription', errorMessage(e));
      }
    })();

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={rx ? `Edit ${rx.rxNo}` : 'Record prescription'}
      description="Saved prescriptions are visible to pharmacists for verification."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button loading={isSubmitting} onClick={() => save(false)}>Save as pending</Button>
          {can('prescriptions.verify') && <Button variant="primary" loading={isSubmitting} onClick={() => save(true)}>Save & verify</Button>}
        </>
      }
    >
      <div className="grid grid-cols-1 gap-5 md:grid-cols-[1fr_220px]">
        <form className="grid grid-cols-1 gap-3 sm:grid-cols-2" noValidate onSubmit={(e) => { e.preventDefault(); save(false); }}>
          <Field label="Patient name" required error={errors.patientName?.message}><Input invalid={!!errors.patientName} {...register('patientName')} /></Field>
          <div className="grid grid-cols-[80px_1fr] gap-2">
            <Field label="Age" error={errors.patientAge?.message}><Input type="number" min={0} {...register('patientAge', { valueAsNumber: true })} /></Field>
            <Field label="Mobile" error={errors.patientPhone?.message}><Input maxLength={10} inputMode="numeric" {...register('patientPhone')} /></Field>
          </div>
          <Field label="Doctor name" required error={errors.doctorName?.message}><Input placeholder="Dr. …" invalid={!!errors.doctorName} {...register('doctorName')} /></Field>
          <Field label="Registration no." required error={errors.doctorRegNo?.message}><Input placeholder="KMC-12345" invalid={!!errors.doctorRegNo} {...register('doctorRegNo')} /></Field>
          <Field label="Clinic / hospital"><Input {...register('clinic')} /></Field>
          <Field label="Issued on" required error={errors.issuedOn?.message}><Input type="date" max={today()} invalid={!!errors.issuedOn} {...register('issuedOn')} /></Field>
          <Field label="Notes" className="sm:col-span-2"><Textarea rows={2} placeholder="Dosage instructions, remarks…" {...register('notes')} /></Field>
          <button type="submit" hidden />
        </form>
        <div className="min-w-0">
          <div className="mb-1 text-xs font-medium text-slate-600">Prescription image <span className="text-red-500">*</span></div>
          {file ? (
            <div className="relative overflow-hidden rounded-md border border-line bg-slate-50">
              {file.url.startsWith('data:image') ? <img src={file.url} alt="Prescription preview" className="h-52 w-full object-contain" /> : <div className="flex h-52 flex-col items-center justify-center gap-2 text-xs text-slate-500"><FileImage className="h-6 w-6" />PDF attached</div>}
              <div className="flex items-center justify-between gap-2 border-t border-line bg-white px-2 py-1.5 text-[11px]">
                <span className="truncate">{file.name}</span>
                <button type="button" onClick={() => setFile(null)} aria-label="Remove file" className="rounded p-0.5 text-slate-400 hover:bg-slate-100"><X className="h-3.5 w-3.5" /></button>
              </div>
            </div>
          ) : (
            <label className="flex h-52 cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 text-center text-xs text-slate-500 transition-colors hover:border-primary hover:bg-primary-50/40">
              <Upload className="h-5 w-5" />
              <span>Click to upload<br /><span className="text-[11px] text-slate-400">JPG, PNG or PDF · max 5 MB</span></span>
              <input type="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
            </label>
          )}
          {fileErr && <div className="mt-1 text-[11px] text-red-600">{fileErr}</div>}
          {rx?.fileName && !file && <div className="mt-1 text-[11px] text-slate-500">On file: {rx.fileName}</div>}
        </div>
      </div>
    </Modal>
  );
}
