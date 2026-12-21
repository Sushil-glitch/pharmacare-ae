import { http } from './client';
import { useAuth } from '@/store/auth';
import { useDb } from '@/store/db';
import type { SessionUser } from '@/types';

export const authService = {
  setupStatus: () => http<{ needsSetup: boolean }>('/api/auth/setup-status'),
  setup: async (payload: {
    name: string;
    email: string;
    phone: string;
    password: string;
    pharmacyName?: string;
  }) => {
    const user = await http<SessionUser>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    useAuth.getState().setUser(user);
    await useDb.getState().hydrate();
    return user;
  },
  login: async (email: string, password: string) => {
    const user = await http<SessionUser>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    await useDb.getState().hydrate();
    useAuth.getState().setUser(user);
    return user;
  },
  logout: async () => {
    await http<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }).catch(() => {});
    useAuth.getState().setUser(null);
    useDb.getState().reset();
  },
  me: () => http<SessionUser>('/api/auth/me'),
  requestPasswordReset: (email: string) =>
    http<{ ok: boolean }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }).then(() => true),
};
