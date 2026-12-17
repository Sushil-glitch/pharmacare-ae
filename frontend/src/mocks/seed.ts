import type {
  AuditLog,
  Batch,
  Customer,
  Expense,
  Medicine,
  Permission,
  Prescription,
  Purchase,
  Role,
  Sale,
  SaleReturn,
  Settings,
  Staff,
  StockMovement,
  Supplier,
  SupplierPayment,
} from '@/types';

export const ALL_PERMISSIONS: { key: Permission; label: string; group: string }[] = [
  { key: 'dashboard', label: 'View dashboard', group: 'General' },
  { key: 'notifications', label: 'View notifications', group: 'General' },
  { key: 'pos', label: 'POS billing', group: 'Sales' },
  { key: 'billing.history', label: 'Billing history', group: 'Sales' },
  { key: 'customers', label: 'Manage customers', group: 'Sales' },
  { key: 'returns', label: 'Create returns', group: 'Sales' },
  { key: 'returns.approve', label: 'Approve returns', group: 'Sales' },
  { key: 'prescriptions', label: 'Manage prescriptions', group: 'Clinical' },
  { key: 'prescriptions.verify', label: 'Verify prescriptions', group: 'Clinical' },
  { key: 'medicines', label: 'Manage medicines', group: 'Stock' },
  { key: 'inventory', label: 'View inventory', group: 'Stock' },
  { key: 'inventory.adjust', label: 'Adjust stock', group: 'Stock' },
  { key: 'expiry', label: 'Expiry management', group: 'Stock' },
  { key: 'purchases', label: 'Purchases', group: 'Procurement' },
  { key: 'suppliers', label: 'Suppliers', group: 'Procurement' },
  { key: 'expenses', label: 'Expenses', group: 'Finance' },
  { key: 'reports', label: 'Reports', group: 'Finance' },
  { key: 'staff', label: 'Staff & permissions', group: 'Admin' },
  { key: 'audit', label: 'Audit logs', group: 'Admin' },
  { key: 'settings', label: 'Settings', group: 'Admin' },
];

export const DEFAULT_PERMISSIONS: Record<Role, Permission[]> = {
  admin: ALL_PERMISSIONS.map((p) => p.key),
  pharmacist: [
    'dashboard',
    'notifications',
    'pos',
    'billing.history',
    'customers',
    'returns',
    'returns.approve',
    'prescriptions',
    'prescriptions.verify',
    'medicines',
    'inventory',
    'inventory.adjust',
    'expiry',
    'purchases',
    'suppliers',
    'reports',
  ],
  cashier: ['dashboard', 'notifications', 'pos', 'billing.history', 'customers', 'returns', 'prescriptions', 'inventory'],
};

export const DEFAULT_SETTINGS: Settings = {
  pharmacy: {
    name: 'PharmaCare Medicals',
    address: '14, MG Road, Near City Hospital',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincode: '560001',
    phone: '+91 80 4123 5678',
    email: 'billing@pharmacare.in',
    gstin: '29ABCDE1234F1Z5',
    drugLicence: 'KA-BLR-20B-104522 / 21B-104523',
    pharmacistInCharge: 'Dr. Meera Iyer, B.Pharm',
  },
  tax: { inclusivePricing: true, defaultGstRate: 12 },
  invoice: {
    prefix: 'PC/25-26/',
    nextNumber: 1,
    defaultFormat: 'a4',
    footerNote: 'Medicines once sold can be returned within 7 days with bill. Keep out of reach of children.',
    showHsn: true,
    showBatch: true,
  },
  inventory: { blockSaleWithinDays: 7, allowLooseTablets: true },
  notifications: { lowStock: true, expiry: true, payments: true, expiryWindowDays: 90 },
  expenseCategories: ['Rent', 'Electricity', 'Salaries', 'Internet & Phone', 'Maintenance', 'Transport', 'Packaging', 'Miscellaneous'],
  permissions: DEFAULT_PERMISSIONS,
};

export interface SeedData {
  medicines: Medicine[];
  batches: Batch[];
  movements: StockMovement[];
  suppliers: Supplier[];
  purchases: Purchase[];
  supplierPayments: SupplierPayment[];
  customers: Customer[];
  sales: Sale[];
  prescriptions: Prescription[];
  returns: SaleReturn[];
  expenses: Expense[];
  staff: Staff[];
  auditLogs: AuditLog[];
  settings: Settings;
  counters: { sale: number; rx: number; ret: number; sret: number };
}

export function buildEmptyState(): SeedData {
  return {
    medicines: [],
    batches: [],
    movements: [],
    suppliers: [],
    purchases: [],
    supplierPayments: [],
    customers: [],
    sales: [],
    prescriptions: [],
    returns: [],
    expenses: [],
    staff: [],
    auditLogs: [],
    settings: DEFAULT_SETTINGS,
    counters: { sale: 0, rx: 0, ret: 0, sret: 0 },
  };
}
