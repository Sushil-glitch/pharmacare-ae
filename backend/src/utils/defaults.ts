import type { Prisma, PrismaClient } from '@prisma/client';

export const ALL_PERMISSION_KEYS = [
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
  'expenses',
  'reports',
  'staff',
  'audit',
  'settings',
] as const;

export type Permission = (typeof ALL_PERMISSION_KEYS)[number];

export const DEFAULT_PERMISSIONS = {
  admin: [...ALL_PERMISSION_KEYS],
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
  cashier: [
    'dashboard',
    'notifications',
    'pos',
    'billing.history',
    'customers',
    'returns',
    'prescriptions',
    'inventory',
  ],
};

export const DEFAULT_SETTINGS = {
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
  tax: {
    inclusivePricing: true,
    defaultGstRate: 12,
  },
  invoice: {
    prefix: 'PC/25-26/',
    nextNumber: 1,
    defaultFormat: 'a4',
    footerNote: 'Medicines once sold can be returned within 7 days with bill. Keep out of reach of children.',
    showHsn: true,
    showBatch: true,
  },
  inventory: {
    blockSaleWithinDays: 7,
    allowLooseTablets: true,
  },
  notifications: {
    lowStock: true,
    expiry: true,
    payments: true,
    expiryWindowDays: 90,
  },
  expenseCategories: [
    'Rent',
    'Electricity',
    'Salaries',
    'Internet & Phone',
    'Maintenance',
    'Transport',
    'Packaging',
    'Miscellaneous',
  ],
  permissions: DEFAULT_PERMISSIONS,
};

type DbClient = PrismaClient | Prisma.TransactionClient;

export async function ensureSettings(db: DbClient) {
  return db.settings.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      ...DEFAULT_SETTINGS,
    },
  });
}

export async function ensureCounter(db: DbClient) {
  return db.counter.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1, sale: 0, rx: 0, ret: 0, sret: 0 },
  });
}
