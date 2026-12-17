import { forwardRef, useMemo, useState } from 'react';
import { ScanBarcode, Search } from 'lucide-react';
import type { Medicine } from '@/types';
import { useDb } from '@/store/db';
import { Badge } from '@/components/ui';
import { formatQty, stockOf } from '@/utils/pharmacy';
import { money } from '@/utils/format';
import { cn } from '@/utils/cn';
import { useDebounce } from '@/hooks';

interface Props {
  onPick: (m: Medicine) => void;
  placeholder?: string;
  autoFocus?: boolean;
  showStock?: boolean;
  allowOutOfStock?: boolean;
  className?: string;
  size?: 'sm' | 'md';
}

export const MedicinePicker = forwardRef<HTMLInputElement, Props>(function MedicinePicker(
  { onPick, placeholder = 'Search medicine, generic or scan barcode…', autoFocus, showStock = true, allowOutOfStock, className, size = 'sm' },
  ref,
) {
  const medicines = useDb((s) => s.medicines);
  const batches = useDb((s) => s.batches);
  const settings = useDb((s) => s.settings);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const dq = useDebounce(q, 80);

  const results = useMemo(() => {
    const t = dq.trim().toLowerCase();
    if (!t) return [];
    return medicines
      .filter((m) => m.active && (m.barcode === t || m.name.toLowerCase().includes(t) || m.genericName.toLowerCase().includes(t) || m.manufacturer.toLowerCase().includes(t)))
      .sort((a, b) => Number(b.name.toLowerCase().startsWith(t)) - Number(a.name.toLowerCase().startsWith(t)) || a.name.localeCompare(b.name))
      .slice(0, 8)
      .map((m) => ({ m, stock: stockOf(m.id, batches, settings) }));
  }, [dq, medicines, batches, settings]);

  const pick = (m: Medicine, stock: number) => {
    if (!allowOutOfStock && stock <= 0) return;
    onPick(m);
    setQ('');
    setOpen(false);
    setActive(0);
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      // exact barcode match is added instantly (scanner input ends with Enter)
      const exact = medicines.find((m) => m.barcode === q.trim());
      if (exact) return pick(exact, stockOf(exact.id, batches, settings));
      const r = results[active];
      if (r) pick(r.m, r.stock);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div className={cn('relative', className)}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          ref={ref}
          value={q}
          autoFocus={autoFocus}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKey}
          placeholder={placeholder}
          aria-label="Search medicines"
          role="combobox"
          aria-expanded={open && results.length > 0}
          className={cn(
            'w-full rounded-md border border-line bg-white pl-9 pr-9 text-[13px] placeholder:text-slate-400 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15',
            size === 'md' ? 'h-10' : 'h-8',
          )}
        />
        <ScanBarcode className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-300" />
      </div>
      {open && dq.trim() && (
        <div className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-lg border border-line bg-white shadow-lg shadow-slate-900/10" role="listbox">
          {results.length === 0 ? (
            <div className="px-3 py-4 text-center text-xs text-slate-500">No medicines match “{dq}”</div>
          ) : (
            results.map(({ m, stock }, i) => {
              const disabled = !allowOutOfStock && stock <= 0;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(m, stock)}
                  className={cn('flex w-full items-center gap-3 border-b border-line px-3 py-2 text-left last:border-0', i === active && 'bg-primary-50/60', disabled && 'cursor-not-allowed opacity-50')}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[13px] font-medium">{m.name}</span>
                      {m.schedule !== 'OTC' && <Badge tone="warning">Rx</Badge>}
                    </div>
                    <div className="truncate text-[11px] text-slate-500">
                      {m.genericName} · {m.manufacturer}
                      {m.rack ? ` · Rack ${m.rack}` : ''}
                    </div>
                  </div>
                  {showStock && (
                    <div className="shrink-0 text-right">
                      <div className="text-[13px] font-medium tabular">{money(m.mrp)}</div>
                      <div className={cn('text-[11px] tabular', stock <= 0 ? 'text-red-600' : stock <= m.reorderLevel ? 'text-amber-600' : 'text-slate-500')}>{stock <= 0 ? 'Out of stock' : formatQty(m, stock)}</div>
                    </div>
                  )}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
});
