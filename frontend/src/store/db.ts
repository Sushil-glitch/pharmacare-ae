import { create } from 'zustand';
import type {
  CustomerPayment,
  HeldBill,
  SupplierReturn,
} from '@/types';
import { buildEmptyState, type SeedData } from '@/mocks/seed';
import { http } from '@/services/client';

export interface DbState extends SeedData {
  supplierReturns: SupplierReturn[];
  customerPayments: CustomerPayment[];
  heldBills: HeldBill[];
  readNotifications: string[];
  hydrated: boolean;
}

interface Actions {
  hydrate: () => Promise<void>;
  reset: () => void;
  markNotificationsRead: (ids: string[]) => Promise<void>;
  removeHeldBill: (id: string) => Promise<void>;
}

export type Db = DbState & Actions;

const initial = (): DbState => ({
  ...buildEmptyState(),
  supplierReturns: [],
  customerPayments: [],
  heldBills: [],
  readNotifications: [],
  hydrated: false,
});

export const useDb = create<Db>()((set) => ({
  ...initial(),
  hydrate: async () => {
    const data = await http<Omit<DbState, 'hydrated'>>('/api/bootstrap');
    set({ ...data, hydrated: true });
  },
  reset: () => set({ ...initial() }),
  markNotificationsRead: async (ids) => {
    set((s) => ({
      readNotifications: Array.from(new Set([...s.readNotifications, ...ids])).slice(-1000),
    }));
    if (ids.length > 0) {
      await http('/api/notifications/read', {
        method: 'POST',
        body: JSON.stringify({ ids }),
      }).catch(() => {});
    }
  },
  removeHeldBill: async (id) => {
    set((s) => ({ heldBills: s.heldBills.filter((h) => h.id !== id) }));
    await http(`/api/sales/held/${id}`, { method: 'DELETE' }).catch(() => {});
  },
}));
