/**
 * API client configured for the Express + Prisma + Neon PostgreSQL backend.
 */
export const API_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:4000').replace(/\/+$/, '');
export const USE_MOCK = (import.meta.env.VITE_USE_MOCK_API ?? 'false') === 'true';

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function http<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    });
  } catch {
    throw new HttpError(0, `Unable to reach API at ${API_URL}. Check VITE_API_URL, CORS_ORIGIN, and that the backend is awake.`);
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new HttpError(res.status, body?.message ?? res.statusText);
  }
  return res.json() as Promise<T>;
}

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');
