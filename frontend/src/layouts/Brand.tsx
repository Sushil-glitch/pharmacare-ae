import { cn } from '@/utils/cn';
export function BrandMark({ className }: { className?: string }) {
  return (
    <div className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary', className)}>
      <svg width="16" height="16" viewBox="0 0 32 32" aria-hidden><path d="M13 6h6v7h7v6h-7v7h-6v-7H6v-6h7z" fill="#fff" /></svg>
    </div>
  );
}
export function Brand({ collapsed }: { collapsed?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <BrandMark />
      {!collapsed && (
        <div className="min-w-0 leading-tight">
          <div className="truncate text-[14px] font-semibold tracking-tight text-ink">PharmaCare</div>
          <div className="truncate text-[10px] font-medium uppercase tracking-wider text-slate-400">Pharmacy Suite</div>
        </div>
      )}
    </div>
  );
}
