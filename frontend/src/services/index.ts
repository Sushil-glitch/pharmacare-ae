import { http } from './client';
import { useDb } from '@/store/db';
import type {
  CartState,
  Customer,
  CustomerPayment,
  Expense,
  ItemCondition,
  Medicine,
  Permission,
  Prescription,
  Purchase,
  PurchaseItem,
  Role,
  Sale,
  SalePayment,
  SaleReturn,
  Settings,
  Staff,
  Supplier,
  SupplierPayment,
  SupplierReturn,
} from '@/types';

const sync = async <T>(fn: () => Promise<T>): Promise<T> => {
  const res = await fn();
  await useDb.getState().hydrate();
  return res;
};

export const medicineService = {
  save: (m: Omit<Medicine, 'id' | 'createdAt'> & { id?: string }) =>
    sync(() =>
      m.id
        ? http<Medicine>(`/api/medicines/${m.id}`, { method: 'PUT', body: JSON.stringify(m) })
        : http<Medicine>('/api/medicines', { method: 'POST', body: JSON.stringify(m) }),
    ),
  bulkImport: (
    items: Array<
      Omit<Medicine, 'id' | 'createdAt'> & {
        openingStrips?: number;
        batchNo?: string;
        expiryDate?: string;
        purchasePrice?: number;
      }
    >,
  ) =>
    sync(() =>
      http<{
        imported: number;
        batchesAdded?: number;
        skipped: number;
        errors: { index: number; name: string; reason: string }[];
      }>('/api/medicines/bulk', { method: 'POST', body: JSON.stringify({ items }) }),
    ),
  remove: (id: string) => sync(() => http<{ ok: boolean }>(`/api/medicines/${id}`, { method: 'DELETE' })),
};

export const inventoryService = {
  adjust: (batchId: string, delta: number, reason: string) =>
    sync(() =>
      http('/api/inventory/adjustments', {
        method: 'POST',
        body: JSON.stringify({ batchId, delta, reason }),
      }),
    ),
  quarantine: (ids: string[], note: string) =>
    sync(() =>
      http('/api/inventory/quarantine', {
        method: 'POST',
        body: JSON.stringify({ ids, note }),
      }),
    ),
  restore: (id: string) =>
    sync(() =>
      http('/api/inventory/restore', {
        method: 'POST',
        body: JSON.stringify({ id }),
      }),
    ),
  writeOff: (ids: string[], note: string) =>
    sync(() =>
      http('/api/inventory/write-off', {
        method: 'POST',
        body: JSON.stringify({ ids, note }),
      }),
    ),
};

export const purchaseService = {
  create: (p: {
    supplierId: string;
    invoiceNo: string;
    invoiceDate: string;
    items: PurchaseItem[];
    paid: number;
    paymentMode: SupplierPayment['mode'];
    notes?: string;
  }) => sync(() => http<Purchase>('/api/purchases', { method: 'POST', body: JSON.stringify(p) })),
  pay: (p: Omit<SupplierPayment, 'id'>) =>
    sync(() => http<SupplierPayment>('/api/purchases/payments', { method: 'POST', body: JSON.stringify(p) })),
};

export const supplierService = {
  save: (s: Omit<Supplier, 'id' | 'createdAt'> & { id?: string }) =>
    sync(() =>
      s.id
        ? http<Supplier>(`/api/suppliers/${s.id}`, { method: 'PUT', body: JSON.stringify(s) })
        : http<Supplier>('/api/suppliers', { method: 'POST', body: JSON.stringify(s) }),
    ),
  remove: (id: string) => sync(() => http<{ ok: boolean }>(`/api/suppliers/${id}`, { method: 'DELETE' })),
  createReturn: (r: { supplierId: string; reason: SupplierReturn['reason']; items: { batchId: string; qty: number }[] }) =>
    sync(() =>
      http<SupplierReturn>(`/api/suppliers/${r.supplierId}/returns`, {
        method: 'POST',
        body: JSON.stringify({ reason: r.reason, items: r.items }),
      }),
    ),
  markCredited: (id: string) =>
    sync(() => http<SupplierReturn>(`/api/suppliers/returns/${id}/credit`, { method: 'POST' })),
};

export const customerService = {
  save: (c: Omit<Customer, 'id' | 'createdAt' | 'creditBalance'> & { id?: string; creditBalance?: number }) =>
    sync(() =>
      c.id
        ? http<Customer>(`/api/customers/${c.id}`, { method: 'PUT', body: JSON.stringify(c) })
        : http<Customer>('/api/customers', { method: 'POST', body: JSON.stringify(c) }),
    ),
  remove: (id: string) => sync(() => http<{ ok: boolean }>(`/api/customers/${id}`, { method: 'DELETE' })),
  receivePayment: (p: Omit<CustomerPayment, 'id' | 'date'>) =>
    sync(() =>
      http<CustomerPayment>(`/api/customers/${p.customerId}/payments`, {
        method: 'POST',
        body: JSON.stringify({ amount: p.amount, mode: p.mode }),
      }),
    ),
};

export const salesService = {
  checkout: (cart: CartState, payments: SalePayment[]) =>
    sync(() =>
      http<Sale>('/api/sales', {
        method: 'POST',
        body: JSON.stringify({ cart, payments }),
      }),
    ),
  hold: (cart: CartState, label: string) =>
    sync(() =>
      http('/api/sales/held', {
        method: 'POST',
        body: JSON.stringify({ cart, label }),
      }),
    ),
  removeHeld: (id: string) => sync(() => http(`/api/sales/held/${id}`, { method: 'DELETE' })),
};

export const prescriptionService = {
  save: (p: Omit<Prescription, 'id' | 'rxNo' | 'createdAt' | 'status' | 'saleIds'> & { id?: string }) =>
    sync(() =>
      p.id
        ? http<Prescription>(`/api/prescriptions/${p.id}`, { method: 'PUT', body: JSON.stringify(p) })
        : http<Prescription>('/api/prescriptions', { method: 'POST', body: JSON.stringify(p) }),
    ),
  decide: (id: string, status: 'verified' | 'rejected', remarks?: string) =>
    sync(() =>
      http<Prescription>(`/api/prescriptions/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ status, remarks }),
      }),
    ),
  remove: (id: string) => sync(() => http<{ ok: boolean }>(`/api/prescriptions/${id}`, { method: 'DELETE' })),
};

export const returnService = {
  create: (r: Omit<SaleReturn, 'id' | 'returnNo' | 'createdAt' | 'createdBy' | 'status' | 'amount' | 'type'>) =>
    sync(() => http<SaleReturn>('/api/returns', { method: 'POST', body: JSON.stringify(r) })),
  approve: (id: string, inspected: ItemCondition[], note?: string) =>
    sync(() =>
      http<SaleReturn>(`/api/returns/${id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ inspected, note }),
      }),
    ),
  reject: (id: string, note: string) =>
    sync(() =>
      http<SaleReturn>(`/api/returns/${id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ note }),
      }),
    ),
};

export const expenseService = {
  save: (e: Omit<Expense, 'id' | 'createdBy'> & { id?: string }) =>
    sync(() =>
      e.id
        ? http<Expense>(`/api/expenses/${e.id}`, { method: 'PUT', body: JSON.stringify(e) })
        : http<Expense>('/api/expenses', { method: 'POST', body: JSON.stringify(e) }),
    ),
  remove: (id: string) => sync(() => http<{ ok: boolean }>(`/api/expenses/${id}`, { method: 'DELETE' })),
};

export const staffService = {
  save: (s: Omit<Staff, 'id' | 'joinedOn'> & { id?: string; joinedOn?: string; password?: string }) =>
    sync(() =>
      s.id
        ? http<Staff>(`/api/staff/${s.id}`, { method: 'PUT', body: JSON.stringify(s) })
        : http<Staff>('/api/staff', { method: 'POST', body: JSON.stringify(s) }),
    ),
  remove: (id: string) => sync(() => http<{ ok: boolean }>(`/api/staff/${id}`, { method: 'DELETE' })),
  setPermissions: (role: Role, perms: Permission[]) =>
    sync(() =>
      http(`/api/staff/permissions/${role}`, {
        method: 'PUT',
        body: JSON.stringify({ permissions: perms }),
      }),
    ),
};

export const settingsService = {
  update: (patch: Partial<Settings>, section: string) =>
    sync(() =>
      http<Settings>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ patch, section }),
      }),
    ),
  reset: async () => {
    await useDb.getState().hydrate();
  },
};

const rxImages = new Map<string, string>();
export const rxImageStore = {
  get: (id: string) => rxImages.get(id),
  set: (id: string, dataUrl: string) => rxImages.set(id, dataUrl),
};
