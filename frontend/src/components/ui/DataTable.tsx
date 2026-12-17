import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown } from 'lucide-react';
import { cn } from '@/utils/cn';
import { EmptyState, Skeleton } from './Feedback';
import { Checkbox } from './Form';

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T, index: number) => ReactNode;
  sort?: (row: T) => string | number;
  align?: 'left' | 'right' | 'center';
  width?: string;
  className?: string;
  /** hide below this breakpoint */
  hideBelow?: 'sm' | 'md' | 'lg';
}

interface Props<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  pageSize?: number;
  onRowClick?: (row: T) => void;
  empty?: { title: string; description?: string; action?: ReactNode; icon?: ReactNode };
  selectable?: boolean;
  selected?: string[];
  onSelect?: (ids: string[]) => void;
  footer?: ReactNode;
  defaultSort?: { key: string; dir: 'asc' | 'desc' };
  dense?: boolean;
  rowClassName?: (row: T) => string | undefined;
}

const hide = { sm: 'max-sm:hidden', md: 'max-md:hidden', lg: 'max-lg:hidden' };

export function DataTable<T>({ columns, rows, rowKey, loading, pageSize = 12, onRowClick, empty, selectable, selected = [], onSelect, footer, defaultSort, dense, rowClassName }: Props<T>) {
  const [sort, setSort] = useState(defaultSort);
  const [page, setPage] = useState(1);
  const sorted = useMemo(() => {
    const col = columns.find((c) => c.key === sort?.key);
    if (!col?.sort || !sort) return rows;
    const f = col.sort;
    return [...rows].sort((a, b) => {
      const x = f(a), y = f(b);
      const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
      return sort.dir === 'asc' ? r : -r;
    });
  }, [rows, sort, columns]);
  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  useEffect(() => setPage(1), [rows.length, sort]);
  const p = Math.min(page, pages);
  const view = sorted.slice((p - 1) * pageSize, p * pageSize);
  const allIds = view.map(rowKey);
  const allSel = allIds.length > 0 && allIds.every((id) => selected.includes(id));
  const someSel = allIds.some((id) => selected.includes(id));
  const align = (a?: string) => (a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : 'text-left');
  const cellPad = dense ? 'px-3 py-1.5' : 'px-3 py-2.5';

  return (
    <div className="min-w-0">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-line bg-slate-50/70">
              {selectable && (
                <th className="w-9 px-3 py-2">
                  <Checkbox checked={allSel} indeterminate={someSel} onChange={(v) => onSelect?.(v ? Array.from(new Set([...selected, ...allIds])) : selected.filter((s) => !allIds.includes(s)))} />
                </th>
              )}
              {columns.map((c) => {
                const active = sort?.key === c.key;
                return (
                  <th key={c.key} style={{ width: c.width }} className={cn('whitespace-nowrap px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500', align(c.align), c.hideBelow && hide[c.hideBelow])}>
                    {c.sort ? (
                      <button
                        type="button"
                        className={cn('inline-flex items-center gap-1 uppercase hover:text-ink', c.align === 'right' && 'flex-row-reverse', active && 'text-ink')}
                        onClick={() => setSort({ key: c.key, dir: active && sort?.dir === 'asc' ? 'desc' : 'asc' })}
                      >
                        {c.header}
                        {active ? sort?.dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" /> : <ChevronsUpDown className="h-3 w-3 opacity-40" />}
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {loading
              ? Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="border-b border-line last:border-0">
                    {selectable && <td className={cellPad} />}
                    {columns.map((c, j) => (
                      <td key={c.key} className={cn(cellPad, c.hideBelow && hide[c.hideBelow])}>
                        <Skeleton className={cn('h-3', j === 0 ? 'w-3/4' : 'w-1/2', c.align === 'right' && 'ml-auto')} />
                      </td>
                    ))}
                  </tr>
                ))
              : view.map((row, i) => {
                  const id = rowKey(row);
                  const isSel = selected.includes(id);
                  return (
                    <tr
                      key={id}
                      onClick={onRowClick ? () => onRowClick(row) : undefined}
                      onKeyDown={onRowClick ? (e) => e.key === 'Enter' && onRowClick(row) : undefined}
                      tabIndex={onRowClick ? 0 : undefined}
                      className={cn('border-b border-line transition-colors last:border-0', onRowClick && 'cursor-pointer hover:bg-slate-50 focus:bg-slate-50 focus:outline-none', isSel && 'bg-primary-50/50', rowClassName?.(row))}
                    >
                      {selectable && (
                        <td className={cellPad} onClick={(e) => e.stopPropagation()}>
                          <Checkbox checked={isSel} onChange={(v) => onSelect?.(v ? [...selected, id] : selected.filter((s) => s !== id))} />
                        </td>
                      )}
                      {columns.map((c) => (
                        <td key={c.key} className={cn(cellPad, 'align-middle', align(c.align), c.align === 'right' && 'tabular whitespace-nowrap', c.hideBelow && hide[c.hideBelow], c.className)}>
                          {c.cell(row, (p - 1) * pageSize + i)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
          </tbody>
          {footer && !loading && rows.length > 0 && <tfoot>{footer}</tfoot>}
        </table>
      </div>
      {!loading && rows.length === 0 && <EmptyState title={empty?.title ?? 'No records found'} description={empty?.description ?? 'Try adjusting your search or filters.'} action={empty?.action} icon={empty?.icon} />}
      {!loading && rows.length > pageSize && (
        <div className="flex items-center justify-between gap-2 border-t border-line px-3 py-2 text-xs text-slate-500">
          <span className="tabular">
            {(p - 1) * pageSize + 1}–{Math.min(p * pageSize, rows.length)} of {rows.length}
          </span>
          <div className="flex items-center gap-1">
            <button aria-label="Previous page" disabled={p === 1} onClick={() => setPage(p - 1)} className="rounded p-1 hover:bg-slate-100 disabled:opacity-40">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-1 tabular">
              {p} / {pages}
            </span>
            <button aria-label="Next page" disabled={p === pages} onClick={() => setPage(p + 1)} className="rounded p-1 hover:bg-slate-100 disabled:opacity-40">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Two-line cell: primary text + muted subtext, both truncating safely. */
export const Cell = ({ title, sub, className }: { title: ReactNode; sub?: ReactNode; className?: string }) => (
  <div className={cn('min-w-0 max-w-[280px]', className)}>
    <div className="truncate font-medium text-ink">{title}</div>
    {sub && <div className="truncate text-[11px] text-slate-500">{sub}</div>}
  </div>
);
