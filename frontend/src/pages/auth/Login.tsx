import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Building2, Eye, EyeOff, Lock, Mail, Phone, User } from 'lucide-react';
import { Alert, Button, Field, Input } from '@/components/ui';
import { authService } from '@/services/auth.service';
import { errorMessage } from '@/services/client';
import { toast } from '@/store/ui';
import { AuthShell } from './AuthShell';

const loginSchema = z.object({
  email: z.string().trim().min(1, 'Email is required').email('Enter a valid email'),
  password: z.string().min(1, 'Password is required'),
});
type LoginForm = z.infer<typeof loginSchema>;

const setupSchema = z.object({
  pharmacyName: z.string().trim().min(2, 'Pharmacy name is required'),
  name: z.string().trim().min(2, 'Full name is required'),
  email: z.string().trim().min(1, 'Email is required').email('Enter a valid email'),
  phone: z.string().trim().min(6, 'Phone is required'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});
type SetupForm = z.infer<typeof setupSchema>;

export default function Login() {
  const nav = useNavigate();
  const loc = useLocation();
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [needsSetup, setNeedsSetup] = useState(false);

  useEffect(() => {
    authService
      .setupStatus()
      .then((res) => setNeedsSetup(res.needsSetup))
      .catch(() => {});
  }, []);

  const loginForm = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const setupForm = useForm<SetupForm>({
    resolver: zodResolver(setupSchema),
    defaultValues: { pharmacyName: '', name: '', email: '', phone: '', password: '' },
  });

  const onLogin = async (v: LoginForm) => {
    setError('');
    try {
      const u = await authService.login(v.email, v.password);
      toast.success(`Welcome back, ${u.name.split(' ')[0] === 'Dr.' ? u.name : u.name.split(' ')[0]}`);
      const from = (loc.state as { from?: string } | null)?.from;
      nav(from && from !== '/login' ? from : '/app', { replace: true });
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const onSetup = async (v: SetupForm) => {
    setError('');
    try {
      const u = await authService.setup(v);
      toast.success('Admin account created', `Welcome, ${u.name}`);
      nav('/app', { replace: true });
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  if (needsSetup) {
    return (
      <AuthShell
        title="Initial setup"
        subtitle="Create the administrator account for your pharmacy."
      >
        <form onSubmit={setupForm.handleSubmit(onSetup)} className="space-y-3" noValidate>
          {error && <Alert tone="danger">{error}</Alert>}
          <Field label="Pharmacy name" error={setupForm.formState.errors.pharmacyName?.message}>
            <Input placeholder="e.g. PharmaCare Medicals" leading={<Building2 className="h-3.5 w-3.5" />} invalid={!!setupForm.formState.errors.pharmacyName} {...setupForm.register('pharmacyName')} />
          </Field>
          <Field label="Admin full name" error={setupForm.formState.errors.name?.message}>
            <Input placeholder="Your name" leading={<User className="h-3.5 w-3.5" />} invalid={!!setupForm.formState.errors.name} {...setupForm.register('name')} />
          </Field>
          <Field label="Email" error={setupForm.formState.errors.email?.message}>
            <Input type="email" placeholder="admin@yourpharmacy.com" leading={<Mail className="h-3.5 w-3.5" />} invalid={!!setupForm.formState.errors.email} {...setupForm.register('email')} />
          </Field>
          <Field label="Phone" error={setupForm.formState.errors.phone?.message}>
            <Input placeholder="9845012345" leading={<Phone className="h-3.5 w-3.5" />} invalid={!!setupForm.formState.errors.phone} {...setupForm.register('phone')} />
          </Field>
          <Field label="Password" error={setupForm.formState.errors.password?.message}>
            <Input
              type={show ? 'text' : 'password'}
              placeholder="Minimum 8 characters"
              leading={<Lock className="h-3.5 w-3.5" />}
              invalid={!!setupForm.formState.errors.password}
              trailing={
                <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} className="rounded p-0.5 hover:text-slate-600">
                  {show ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              }
              {...setupForm.register('password')}
            />
          </Field>
          <Button type="submit" variant="primary" size="md" className="w-full" loading={setupForm.formState.isSubmitting}>
            Create admin & sign in
          </Button>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Sign in"
      subtitle="Use your staff account to access the pharmacy console."
    >
      <form onSubmit={loginForm.handleSubmit(onLogin)} className="space-y-3.5" noValidate>
        {error && <Alert tone="danger">{error}</Alert>}
        <Field label="Email" error={loginForm.formState.errors.email?.message}>
          <Input type="email" autoComplete="username" autoFocus placeholder="you@pharmacy.com" leading={<Mail className="h-3.5 w-3.5" />} invalid={!!loginForm.formState.errors.email} {...loginForm.register('email')} />
        </Field>
        <Field label="Password" error={loginForm.formState.errors.password?.message}>
          <Input
            type={show ? 'text' : 'password'}
            autoComplete="current-password"
            placeholder="••••••••"
            leading={<Lock className="h-3.5 w-3.5" />}
            invalid={!!loginForm.formState.errors.password}
            trailing={
              <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} className="rounded p-0.5 hover:text-slate-600">
                {show ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            }
            {...loginForm.register('password')}
          />
        </Field>
        <div className="flex justify-end">
          <Link to="/forgot-password" className="text-xs font-medium text-primary hover:underline">Forgot password?</Link>
        </div>
        <Button type="submit" variant="primary" size="md" className="w-full" loading={loginForm.formState.isSubmitting}>
          Sign in
        </Button>
      </form>
    </AuthShell>
  );
}
