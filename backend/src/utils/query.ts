import { z } from 'zod';

export const listQuerySchema = z.object({
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(500).default(50),
  sort: z.string().trim().optional(),
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
});

export type ListQuery = z.infer<typeof listQuerySchema>;

export function parseSort(sort: string | undefined, allowed: string[], fallbackField: string, fallbackDir: 'asc' | 'desc' = 'desc') {
  if (!sort) return { [fallbackField]: fallbackDir };
  const desc = sort.startsWith('-');
  const field = desc ? sort.slice(1) : sort;
  if (!allowed.includes(field)) return { [fallbackField]: fallbackDir };
  return { [field]: desc ? 'desc' : 'asc' };
}

export function dateRangeFilter(from?: string, to?: string) {
  if (!from && !to) return undefined;
  const filter: { gte?: Date; lte?: Date } = {};
  if (from) filter.gte = new Date(`${from.slice(0, 10)}T00:00:00.000Z`);
  if (to) filter.lte = new Date(`${to.slice(0, 10)}T23:59:59.999Z`);
  return filter;
}

export function stringDateRangeFilter(from?: string, to?: string) {
  if (!from && !to) return undefined;
  const filter: { gte?: string; lte?: string } = {};
  if (from) filter.gte = from.slice(0, 10);
  if (to) filter.lte = to.slice(0, 10);
  return filter;
}
