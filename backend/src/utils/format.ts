import { Prisma } from '@prisma/client';

export const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

export const money = (n: number): string =>
  `₹${round2(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const pad = (n: number, width = 4): string => String(n).padStart(width, '0');

export const today = (): string => new Date().toISOString().slice(0, 10);

export const daysUntil = (isoDateStr: string): number => {
  const target = new Date(`${isoDateStr.slice(0, 10)}T00:00:00.000Z`).getTime();
  const now = new Date(`${today()}T00:00:00.000Z`).getTime();
  return Math.round((target - now) / 86_400_000);
};

export function toNum(val: unknown): number {
  if (typeof val === 'number') return round2(val);
  if (val instanceof Prisma.Decimal) return round2(val.toNumber());
  if (typeof val === 'string') return round2(Number(val));
  return 0;
}

/**
 * Recursively converts Prisma Decimal instances to rounded numbers and Dates to ISO strings.
 */
export function serialize<T>(data: T): T {
  if (data === null || data === undefined) return data;
  if (data instanceof Prisma.Decimal) return round2(data.toNumber()) as unknown as T;
  if (data instanceof Date) return data.toISOString() as unknown as T;
  if (Array.isArray(data)) return data.map(serialize) as unknown as T;
  if (typeof data === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data)) {
      if (v !== undefined) out[k] = serialize(v);
    }
    return out as T;
  }
  return data;
}
