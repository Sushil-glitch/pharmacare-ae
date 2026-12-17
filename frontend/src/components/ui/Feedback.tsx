import type { ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Info, Inbox, XCircle, X } from 'lucide-react';
import { useUI } from '@/store/ui';
import { cn } from '@/utils/cn';
import { Button } from './Button';
import { Modal } from './Overlay';

export const Skeleton = ({ className }: { className?: string }) => <div className={cn('skeleton h-3', className)} />;

export function EmptyState({ icon, title, description, action, className }: { icon?: ReactNode; title: string; description?: string; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-12 text-center', className)}>
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-400">{icon ?? <Inbox className="h-5 w-5" />}</div>
      <div className="text-[13px] font-medium text-ink">{title}</div>
      {description && <p className="mt-1 max-w-sm text-xs text-slate-500">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <EmptyState
      icon={<XCircle className="h-5 w-5 text-red-500" />}
      title="Something went wrong"
      description={message}
      action={onRetry && <Button onClick={onRetry}>Try again</Button>}
    />
  );
}

export function Alert({ tone = 'info', title, children, action }: { tone?: 'info' | 'warning' | 'danger' | 'success'; title?: string; children?: ReactNode; action?: ReactNode }) {
  const map = {
    info: ['bg-sky-50 border-sky-200 text-sky-900', Info],
    warning: ['bg-amber-50 border-amber-200 text-amber-900', AlertTriangle],
    danger: ['bg-red-50 border-red-200 text-red-900', XCircle],
    success: ['bg-emerald-50 border-emerald-200 text-emerald-900', CheckCircle2],
  } as const;
  const [cls, Icon] = map[tone];
  return (
    <div className={cn('flex items-start gap-2.5 rounded-md border px-3 py-2 text-xs', cls)}>
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <div className="min-w-0 flex-1">
        {title && <div className="font-medium">{title}</div>}
        {children && <div className={cn(title && 'mt-0.5', 'opacity-90')}>{children}</div>}
      </div>
      {action}
    </div>
  );
}

const toastIcon = {
  success: <CheckCircle2 className="h-4 w-4 text-emerald-600" />,
  error: <XCircle className="h-4 w-4 text-red-600" />,
  info: <Info className="h-4 w-4 text-sky-600" />,
  warning: <AlertTriangle className="h-4 w-4 text-amber-600" />,
};

export function Toaster() {
  const toasts = useUI((s) => s.toasts);
  const dismiss = useUI((s) => s.dismissToast);
  return (
    <div className="pointer-events-none fixed right-4 top-16 z-[60] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2" aria-live="polite">
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, x: 24 }}
            transition={{ duration: 0.18 }}
            className="pointer-events-auto flex items-start gap-2.5 rounded-lg border border-line bg-white px-3 py-2.5 shadow-lg shadow-slate-900/5"
          >
            <span className="mt-px">{toastIcon[t.kind]}</span>
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-medium text-ink">{t.title}</div>
              {t.message && <div className="mt-0.5 break-words text-xs text-slate-500">{t.message}</div>}
            </div>
            <button onClick={() => dismiss(t.id)} aria-label="Dismiss" className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
              <X className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

export function ConfirmHost() {
  const c = useUI((s) => s.confirm);
  const set = useUI((s) => s.setConfirm);
  const close = (v: boolean) => {
    c?.resolve(v);
    set(null);
  };
  return (
    <Modal
      open={!!c}
      onClose={() => close(false)}
      size="sm"
      title={c?.title ?? ''}
      footer={
        <>
          <Button onClick={() => close(false)}>Cancel</Button>
          <Button variant={c?.tone === 'danger' ? 'danger' : 'primary'} onClick={() => close(true)} data-autofocus>
            {c?.confirmLabel ?? 'Confirm'}
          </Button>
        </>
      }
    >
      <p className="text-[13px] text-slate-600">{c?.message}</p>
    </Modal>
  );
}
