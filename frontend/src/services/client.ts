/**
 * API client configured for the Express + Prisma + Neon PostgreSQL backend.
 */
export const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000';
export const USE_MOCK = (import.meta.env.VITE_USE_MOCK_API ?? 'false') === 'true';

export async function http<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.message ?? res.statusText);
  }
  return res.json() as Promise<T>;
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');
