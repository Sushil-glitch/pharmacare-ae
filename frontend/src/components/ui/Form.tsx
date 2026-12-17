import { forwardRef, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import { cn } from '@/utils/cn';

const base =
  'min-w-0 rounded-md border border-line bg-white px-2.5 text-[13px] text-ink placeholder:text-slate-400 transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500';
const width = (c?: string) => (c && /(^|\s)(w-|flex-1)/.test(c) ? '' : 'w-full');
const invalid = 'border-red-400 focus:border-red-500 focus:ring-red-500/15';

type InputProps = InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean; leading?: ReactNode; trailing?: ReactNode };
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ className, invalid: inv, leading, trailing, ...rest }, ref) {
  if (!leading && !trailing) return <input ref={ref} className={cn(base, width(className), 'h-8', inv && invalid, className)} {...rest} />;
  return (
    <div className={cn('relative flex items-center', className)}>
      {leading && <span className="pointer-events-none absolute left-2.5 flex text-slate-400">{leading}</span>}
      <input ref={ref} className={cn(base, 'w-full h-8', leading && 'pl-8', trailing && 'pr-8', inv && invalid)} {...rest} />
      {trailing && <span className="absolute right-2 flex items-center text-slate-400">{trailing}</span>}
    </div>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(function Textarea(
  { className, invalid: inv, rows = 3, ...rest },
  ref,
) {
  return <textarea ref={ref} rows={rows} className={cn(base, 'w-full resize-y py-1.5', inv && invalid, className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }>(function Select(
  { className, invalid: inv, children, ...rest },
  ref,
) {
  return (
    <div className={cn('relative min-w-0', className)}>
      <select ref={ref} className={cn(base, 'w-full h-8 cursor-pointer appearance-none truncate pr-7', inv && invalid)} {...rest}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
    </div>
  );
});

export function Field({ label, error, hint, required, children, className }: { label?: string; error?: string; hint?: string; required?: boolean; children: ReactNode; className?: string }) {
  return (
    <label className={cn('flex min-w-0 flex-col gap-1', className)}>
      {label && (
        <span className="truncate text-xs font-medium text-slate-600">
          {label}
          {required && <span className="ml-0.5 text-red-500">*</span>}
        </span>
      )}
      {children}
      {error ? <span className="text-[11px] leading-4 text-red-600">{error}</span> : hint ? <span className="text-[11px] leading-4 text-slate-500">{hint}</span> : null}
    </label>
  );
}

export function SearchInput({ value, onChange, placeholder = 'Search…', className, autoFocus }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string; autoFocus?: boolean }) {
  return (
    <Input
      className={cn('w-full sm:w-64', className)}
      value={value}
      autoFocus={autoFocus}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      leading={<Search className="h-3.5 w-3.5" />}
      trailing={
        value ? (
          <button type="button" aria-label="Clear search" onClick={() => onChange('')} className="rounded p-0.5 hover:bg-slate-100 hover:text-slate-600">
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null
      }
    />
  );
}

export function Checkbox({ checked, onChange, label, disabled, indeterminate }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; disabled?: boolean; indeterminate?: boolean }) {
  return (
    <label className={cn('inline-flex min-w-0 cursor-pointer items-center gap-2 select-none', disabled && 'cursor-not-allowed opacity-60')}>
      <input
        type="checkbox"
        className="h-3.5 w-3.5 shrink-0 cursor-pointer rounded border-slate-300 accent-[#0F766E]"
        checked={checked}
        disabled={disabled}
        ref={(el) => {
          if (el) el.indeterminate = !!indeterminate && !checked;
        }}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label && <span className="truncate text-[13px] text-ink">{label}</span>}
    </label>
  );
}

export function Switch({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: string; description?: string; disabled?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4">
      {(label || description) && (
        <div className="min-w-0">
          {label && <div className="text-[13px] font-medium text-ink">{label}</div>}
          {description && <div className="text-xs text-slate-500">{description}</div>}
        </div>
      )}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn('relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors disabled:opacity-50', checked ? 'bg-primary' : 'bg-slate-300')}
      >
        <span className={cn('inline-block h-4 w-4 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-[18px]' : 'translate-x-0.5')} />
      </button>
    </div>
  );
}
