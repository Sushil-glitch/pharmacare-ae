import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { SessionUser } from '@/types';

interface AuthState {
  user: SessionUser | null;
  setUser: (u: SessionUser | null) => void;
}

/** Only non-sensitive session info (no password/token) is persisted. */
export const useAuth = create<AuthState>()(
  persist((set) => ({ user: null, setUser: (user) => set({ user }) }), { name: 'pharmacare-session' }),
);

export const actor = () => useAuth.getState().user ?? { id: 'system', name: 'System', email: '', role: 'admin' as const };
