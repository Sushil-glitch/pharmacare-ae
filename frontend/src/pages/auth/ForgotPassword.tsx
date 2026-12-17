import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft, MailCheck, Mail } from 'lucide-react';
import { Button, Field, Input } from '@/components/ui';
import { authService } from '@/services/auth.service';
import { AuthShell } from './AuthShell';

const schema = z.object({ email: z.string().trim().min(1, 'Email is required').email('Enter a valid email') });

export default function ForgotPassword() {
  const [sent, setSent] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<{ email: string }>({ resolver: zodResolver(schema) });
  return (
    <AuthShell title={sent ? 'Check your inbox' : 'Reset password'} subtitle={sent ? 'Mock flow — no email is actually sent.' : "Enter your account email and we'll send a reset link."}>
      {sent ? (
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-md bg-primary-50 p-3 text-xs text-primary-900">
            <MailCheck className="h-4 w-4 shrink-0" />
            <span className="min-w-0 break-words">If an account exists for <b>{sent}</b>, a password reset link has been sent.</span>
          </div>
          <Link to="/login"><Button className="w-full" size="md" icon={<ArrowLeft className="h-3.5 w-3.5" />}>Back to sign in</Button></Link>
        </div>
      ) : (
        <form noValidate className="space-y-4" onSubmit={handleSubmit(async (v) => { await authService.requestPasswordReset(v.email); setSent(v.email); })}>
          <Field label="Email" error={errors.email?.message}>
            <Input type="email" autoFocus placeholder="you@pharmacare.in" leading={<Mail className="h-3.5 w-3.5" />} invalid={!!errors.email} {...register('email')} />
          </Field>
          <Button type="submit" variant="primary" size="md" className="w-full" loading={isSubmitting}>Send reset link</Button>
          <Link to="/login" className="flex items-center justify-center gap-1 text-xs font-medium text-slate-500 hover:text-ink">
            <ArrowLeft className="h-3 w-3" /> Back to sign in
          </Link>
        </form>
      )}
    </AuthShell>
  );
}
