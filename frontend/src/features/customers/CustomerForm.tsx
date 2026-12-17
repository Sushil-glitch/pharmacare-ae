import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { Customer } from '@/types';
import { Button, Field, Input, Modal, Textarea } from '@/components/ui';
import { customerService } from '@/services';
import { errorMessage } from '@/services/client';
import { toast } from '@/store/ui';

const schema = z.object({
  name: z.string().trim().min(2, 'Name is required'),
  phone: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number'),
  email: z.union([z.literal(''), z.string().trim().email('Invalid email')]),
  address: z.string().trim().max(200).optional(),
  creditLimit: z.number({ error: 'Enter a number' }).min(0, 'Cannot be negative').max(500000),
});
type F = z.infer<typeof schema>;

export function CustomerForm({ open, onClose, customer, onSaved, initialName }: { open: boolean; onClose: () => void; customer?: Customer | null; onSaved?: (c: Customer) => void; initialName?: string }) {
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<F>({ resolver: zodResolver(schema) });
  useEffect(() => {
    if (open) reset({ name: customer?.name ?? initialName ?? '', phone: customer?.phone ?? '', email: customer?.email ?? '', address: customer?.address ?? '', creditLimit: customer?.creditLimit ?? 0 });
  }, [open, customer, reset, initialName]);
  const submit = async (v: F) => {
    try {
      const c = await customerService.save({ ...v, email: v.email || undefined, id: customer?.id });
      toast.success(customer ? 'Customer updated' : 'Customer added', c.name);
      onSaved?.(c);
      onClose();
    } catch (e) {
      toast.error('Could not save customer', errorMessage(e));
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={customer ? 'Edit customer' : 'New customer'}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={isSubmitting} onClick={handleSubmit(submit)}>Save customer</Button>
        </>
      }
    >
      <form className="grid grid-cols-1 gap-3 sm:grid-cols-2" onSubmit={handleSubmit(submit)} noValidate>
        <Field label="Full name" required error={errors.name?.message} className="sm:col-span-2"><Input invalid={!!errors.name} {...register('name')} /></Field>
        <Field label="Mobile" required error={errors.phone?.message}><Input inputMode="numeric" maxLength={10} invalid={!!errors.phone} {...register('phone')} /></Field>
        <Field label="Email" error={errors.email?.message}><Input type="email" invalid={!!errors.email} {...register('email')} /></Field>
        <Field label="Credit limit (₹)" error={errors.creditLimit?.message} hint="0 disables credit sales"><Input type="number" min={0} step="100" invalid={!!errors.creditLimit} {...register('creditLimit', { valueAsNumber: true })} /></Field>
        <Field label="Address" className="sm:col-span-2"><Textarea rows={2} {...register('address')} /></Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
