import { Input, Select } from '@/components/ui';
import { addDays, isoDate, today } from '@/utils/date';

export type Range = { from: string; to: string };
const presets: Record<string, () => Range> = {
  today: () => ({ from: today(), to: today() }),
  '7d': () => ({ from: isoDate(addDays(new Date(), -6)), to: today() }),
  '30d': () => ({ from: isoDate(addDays(new Date(), -29)), to: today() }),
  '90d': () => ({ from: isoDate(addDays(new Date(), -89)), to: today() }),
  month: () => {
    const d = new Date();
    return { from: isoDate(new Date(d.getFullYear(), d.getMonth(), 1, 12)), to: today() };
  },
  all: () => ({ from: '', to: '' }),
};
export const rangePreset = (k: keyof typeof presets) => presets[k]();

export function DateRange({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  const current = Object.entries(presets).find(([, f]) => {
    const r = f();
    return r.from === value.from && r.to === value.to;
  })?.[0] ?? 'custom';
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select className="w-36" value={current} onChange={(e) => e.target.value !== 'custom' && onChange(presets[e.target.value]())} aria-label="Date range">
        <option value="today">Today</option>
        <option value="7d">Last 7 days</option>
        <option value="30d">Last 30 days</option>
        <option value="90d">Last 90 days</option>
        <option value="month">This month</option>
        <option value="all">All time</option>
        <option value="custom" disabled>Custom</option>
      </Select>
      <Input type="date" className="w-[136px]" value={value.from} max={value.to || undefined} onChange={(e) => onChange({ ...value, from: e.target.value })} aria-label="From date" />
      <span className="text-xs text-slate-400">to</span>
      <Input type="date" className="w-[136px]" value={value.to} min={value.from || undefined} onChange={(e) => onChange({ ...value, to: e.target.value })} aria-label="To date" />
    </div>
  );
}
