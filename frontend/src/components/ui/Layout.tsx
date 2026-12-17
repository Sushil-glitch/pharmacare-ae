import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { cn } from '@/utils/cn';
import { Skeleton } from './Feedback';

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <h1 className="truncate text-lg font-semibold tracking-tight text-ink">{title}</h1>
        {description && <p className="mt-0.5 text-xs text-slate-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Panel({ title, actions, children, className, bodyClassName, description }: { title?: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string }) {
  return (
    <section className={cn('min-w-0 rounded-lg border border-line bg-white', className)}>
      {(title || actions) && (
        <header className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2">
          <div className="min-w-0">
            {title && <h2 className="truncate text-[13px] font-semibold text-ink">{title}</h2>}
            {description && <p className="truncate text-[11px] text-slate-500">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cn(bodyClassName)}>{children}</div>
    </section>
  );
}

export function Toolbar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5', className)}>{children}</div>;
}

export function StatStrip({ items, loading }: { items: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'default' | 'warning' | 'danger' | 'success' }[]; loading?: boolean }) {
  return (
    <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-line bg-white sm:grid-cols-3 xl:grid-cols-6 [&>*]:border-line">
      {items.map((it, i) => (
        <div key={it.label} className={cn('min-w-0 px-4 py-3', i > 0 && 'border-l', 'max-xl:[&:nth-child(n+4)]:border-t max-sm:[&:nth-child(n+3)]:border-t max-sm:[&:nth-child(odd)]:border-l-0 sm:max-xl:[&:nth-child(3n+1)]:border-l-0')}>
          <div className="truncate text-[11px] font-medium uppercase tracking-wide text-slate-500">{it.label}</div>
          {loading ? (
            <Skeleton className="mt-2 h-5 w-24" />
          ) : (
            <div className={cn('mt-1 truncate text-lg font-semibold tabular', it.tone === 'danger' ? 'text-red-600' : it.tone === 'warning' ? 'text-amber-600' : it.tone === 'success' ? 'text-emerald-700' : 'text-ink')}>{it.value}</div>
          )}
          {it.hint && <div className="mt-0.5 truncate text-[11px] text-slate-500">{it.hint}</div>}
        </div>
      ))}
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange, className }: { tabs: { value: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void; className?: string }) {
  return (
    <div role="tablist" className={cn('flex min-w-0 items-center gap-1 overflow-x-auto', className)}>
      {tabs.map((t) => {
        const active = t.value === value;
        return (
          <button
            key={t.value}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.value)}
            className={cn('relative flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-[13px] font-medium transition-colors', active ? 'text-primary' : 'text-slate-500 hover:bg-slate-100 hover:text-ink')}
          >
            {active && <motion.span layoutId={`tab-${tabs.map((x) => x.value).join()}`} className="absolute inset-0 rounded-md bg-primary-50 ring-1 ring-inset ring-primary-200" transition={{ duration: 0.2 }} />}
            <span className="relative">{t.label}</span>
            {t.count !== undefined && <span className={cn('relative rounded px-1 text-[10px] tabular', active ? 'bg-primary/10' : 'bg-slate-100 text-slate-500')}>{t.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function DescList({ items, cols = 2 }: { items: { label: string; value: ReactNode }[]; cols?: 2 | 3 }) {
  return (
    <dl className={cn('grid grid-cols-1 gap-x-6 gap-y-3', cols === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
      {items.map((i) => (
        <div key={i.label} className="min-w-0">
          <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{i.label}</dt>
          <dd className="mt-0.5 break-words text-[13px] text-ink">{i.value || '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

export const PageFade = ({ children }: { children: ReactNode }) => (
  <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, ease: 'easeOut' }}>
    {children}
  </motion.div>
);
