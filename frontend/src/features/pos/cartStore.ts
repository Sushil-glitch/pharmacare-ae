import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { CartLine, CartState, SaleUnit } from '@/types';
import { uid } from '@/utils/id';

const blank = (): CartState => ({
  id: uid('cart-'),
  lines: [],
  customerName: '',
  customerPhone: '',
  doctorName: '',
  billDiscountType: 'pct',
  billDiscountValue: 0,
});

interface CartStore {
  cart: CartState;
  addItem: (medicineId: string, unit: SaleUnit, qty?: number) => string;
  updateLine: (key: string, patch: Partial<CartLine>) => void;
  removeLine: (key: string) => void;
  patch: (p: Partial<CartState>) => void;
  load: (c: CartState) => void;
  reset: () => void;
}

/** Current POS bill; persisted so a refresh never loses an in-progress sale. */
export const useCart = create<CartStore>()(
  persist(
    (set, get) => ({
      cart: blank(),
      addItem: (medicineId, unit, qty = 1) => {
        const { cart } = get();
        const existing = cart.lines.find((l) => l.medicineId === medicineId && l.unit === unit && l.batchId === null);
        if (existing) {
          set({ cart: { ...cart, lines: cart.lines.map((l) => (l.key === existing.key ? { ...l, qty: l.qty + qty } : l)) } });
          return existing.key;
        }
        const key = uid('l');
        set({ cart: { ...cart, lines: [...cart.lines, { key, medicineId, unit, qty, batchId: null, discountPct: 0 }] } });
        return key;
      },
      updateLine: (key, p) => set((s) => ({ cart: { ...s.cart, lines: s.cart.lines.map((l) => (l.key === key ? { ...l, ...p } : l)) } })),
      removeLine: (key) => set((s) => ({ cart: { ...s.cart, lines: s.cart.lines.filter((l) => l.key !== key) } })),
      patch: (p) => set((s) => ({ cart: { ...s.cart, ...p } })),
      load: (c) => set({ cart: c }),
      reset: () => set({ cart: blank() }),
    }),
    { name: 'pharmacare-pos-cart' },
  ),
);
