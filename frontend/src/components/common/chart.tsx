/** Chart tokens — categorical slots validated for CVD separation & contrast on white. */
export const SERIES = ['#0D9488', '#D97706'] as const;
export const GRID = '#EEF2F6';
export const AXIS = { fontSize: 11, fill: '#64748B' };

export function ChartTooltip({ active, payload, label, format }: { active?: boolean; payload?: { name?: string; value?: number; color?: string }[]; label?: string; format: (n: number) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-line bg-white px-2.5 py-2 text-xs shadow-lg shadow-slate-900/5">
      <div className="mb-1 font-medium text-ink">{label}</div>
      {payload.map((p) => (
        <div key={p.name} className="flex items-center gap-2 text-slate-600">
          <span className="h-2 w-2 rounded-sm" style={{ background: p.color }} />
          <span className="flex-1">{p.name}</span>
          <span className="font-medium tabular text-ink">{format(Number(p.value))}</span>
        </div>
      ))}
    </div>
  );
}

export const Legend = ({ items }: { items: { label: string; color: string }[] }) => (
  <div className="flex items-center gap-3 text-[11px] text-slate-600">
    {items.map((i) => (
      <span key={i.label} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: i.color }} />{i.label}</span>
    ))}
  </div>
);
