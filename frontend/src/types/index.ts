export type Role = 'admin' | 'pharmacist' | 'cashier';
export type ID = string;

export type Permission =
  | 'dashboard'
  | 'pos'
  | 'billing.history'
  | 'medicines'
  | 'inventory'
  | 'inventory.adjust'
  | 'purchases'
  | 'suppliers'
  | 'customers'
  | 'prescriptions'
  | 'prescriptions.verify'
  | 'expiry'
  | 'returns'
  | 'returns.approve'
  | 'expenses'
  | 'reports'
  | 'notifications'
  | 'staff'
  | 'audit'
  | 'settings';

export type DosageForm = 'Tablet' | 'Capsule' | 'Syrup' | 'Injection' | 'Ointment' | 'Drops' | 'Inhaler' | 'Powder';
/** Indian drug schedule — OTC needs no prescription; H, H1, X require one. */
export type Schedule = 'OTC' | 'H' | 'H1' | 'X';
export type SaleUnit = 'tablet' | 'strip' | 'box';
export type GstRate = 0 | 5 | 12 | 18;
export type PaymentMode = 'cash' | 'upi' | 'card' | 'credit';

export interface Medicine {
  id: ID;
  name: string;
  genericName: string;
  manufacturer: string;
  category: string;
  form: DosageForm;
  hsn: string;
  barcode: string;
  /** MRP per strip/pack (GST inclusive) */
  mrp: number;
  gstRate: GstRate;
  /** smallest units per strip (tablets/capsules). 1 for bottles, tubes etc. */
  unitsPerStrip: number;
  /** strips (packs) per box */
  stripsPerBox: number;
  schedule: Schedule;
  /** reorder level in base units */
  reorderLevel: number;
  rack?: string;
  active: boolean;
  createdAt: string;
}

export type BatchStatus = 'active' | 'quarantined' | 'returned' | 'written_off';

export interface Batch {
  id: ID;
  medicineId: ID;
  batchNo: string;
  mfgDate: string;
  expiryDate: string;
  /** cost per strip excl. GST */
  purchasePrice: number;
  /** MRP per strip */
  mrp: number;
  /** selling price per strip (GST inclusive when inclusive pricing) */
  sellingPrice: number;
  /** quantity in base units */
  quantity: number;
  supplierId?: ID;
  purchaseId?: ID;
  status: BatchStatus;
  receivedAt: string;
}

export type MovementType = 'purchase' | 'sale' | 'sale_return' | 'adjustment' | 'quarantine' | 'supplier_return' | 'write_off' | 'opening';

export interface StockMovement {
  id: ID;
  at: string;
  medicineId: ID;
  batchId: ID;
  type: MovementType;
  /** signed quantity in base units */
  qty: number;
  balance: number;
  ref?: string;
  note?: string;
  by: string;
}

export interface Supplier {
  id: ID;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  gstin: string;
  drugLicence: string;
  address: string;
  paymentTermsDays: number;
  active: boolean;
  createdAt: string;
}

export interface PurchaseItem {
  medicineId: ID;
  batchNo: string;
  mfgDate: string;
  expiryDate: string;
  /** strips */
  qty: number;
  freeQty: number;
  purchasePrice: number;
  mrp: number;
  sellingPrice: number;
  gstRate: GstRate;
  discountPct: number;
}

export type PaymentStatus = 'paid' | 'partial' | 'unpaid';

export interface Purchase {
  id: ID;
  invoiceNo: string;
  supplierId: ID;
  invoiceDate: string;
  items: PurchaseItem[];
  subtotal: number;
  discount: number;
  taxTotal: number;
  total: number;
  paid: number;
  paymentStatus: PaymentStatus;
  notes?: string;
  createdAt: string;
  createdBy: string;
}

export interface SupplierPayment {
  id: ID;
  supplierId: ID;
  purchaseId?: ID;
  amount: number;
  mode: Exclude<PaymentMode, 'credit'> | 'bank';
  reference?: string;
  date: string;
}

export interface SupplierReturnItem {
  batchId: ID;
  medicineId: ID;
  qty: number;
  amount: number;
}
export interface SupplierReturn {
  id: ID;
  returnNo: string;
  supplierId: ID;
  reason: 'expired' | 'near_expiry' | 'damaged' | 'other';
  items: SupplierReturnItem[];
  total: number;
  status: 'pending' | 'credited';
  date: string;
  createdBy: string;
}

export interface Customer {
  id: ID;
  name: string;
  phone: string;
  email?: string;
  address?: string;
  creditLimit: number;
  /** amount the customer owes the pharmacy */
  creditBalance: number;
  createdAt: string;
}

export interface CustomerPayment {
  id: ID;
  customerId: ID;
  amount: number;
  mode: Exclude<PaymentMode, 'credit'>;
  date: string;
}

export interface SaleAllocation {
  batchId: ID;
  batchNo: string;
  expiryDate: string;
  baseQty: number;
  /** per base unit price */
  unitPrice: number;
  unitCost: number;
}

export interface SaleItem {
  medicineId: ID;
  name: string;
  hsn: string;
  schedule: Schedule;
  unit: SaleUnit;
  qty: number;
  baseQty: number;
  allocations: SaleAllocation[];
  mrp: number;
  gross: number;
  discountPct: number;
  discount: number;
  taxable: number;
  gstRate: GstRate;
  tax: number;
  net: number;
  cost: number;
  returnedBaseQty: number;
}

export interface SalePayment {
  mode: PaymentMode;
  amount: number;
  reference?: string;
}

export type SaleStatus = 'paid' | 'credit' | 'partially_returned' | 'returned';

export interface Sale {
  id: ID;
  invoiceNo: string;
  cartId: string;
  date: string;
  customerId?: ID;
  customerName: string;
  customerPhone?: string;
  doctorName?: string;
  prescriptionId?: ID;
  items: SaleItem[];
  gross: number;
  itemDiscount: number;
  billDiscount: number;
  taxable: number;
  cgst: number;
  sgst: number;
  roundOff: number;
  total: number;
  payments: SalePayment[];
  change: number;
  status: SaleStatus;
  cashier: string;
}

export interface HeldBill {
  id: ID;
  label: string;
  createdAt: string;
  cart: CartState;
}

export interface CartLine {
  key: string;
  medicineId: ID;
  unit: SaleUnit;
  qty: number;
  /** null = automatic FEFO */
  batchId: ID | null;
  discountPct: number;
}

export interface CartState {
  id: string;
  lines: CartLine[];
  customerId?: ID;
  customerName: string;
  customerPhone: string;
  doctorName: string;
  prescriptionId?: ID;
  billDiscountType: 'pct' | 'flat';
  billDiscountValue: number;
}

export type PrescriptionStatus = 'pending' | 'verified' | 'rejected';
export interface Prescription {
  id: ID;
  rxNo: string;
  patientName: string;
  patientAge?: number;
  patientPhone?: string;
  doctorName: string;
  doctorRegNo: string;
  clinic?: string;
  issuedOn: string;
  fileName?: string;
  fileUrl?: string;
  notes?: string;
  status: PrescriptionStatus;
  verifiedBy?: string;
  verifiedAt?: string;
  remarks?: string;
  saleIds: ID[];
  createdAt: string;
}

export type ItemCondition = 'resellable' | 'damaged' | 'expired';
export interface ReturnItem {
  itemIndex: number;
  medicineId: ID;
  name: string;
  baseQty: number;
  amount: number;
  condition: ItemCondition;
}
export interface SaleReturn {
  id: ID;
  returnNo: string;
  saleId: ID;
  invoiceNo: string;
  customerName: string;
  type: 'full' | 'partial';
  items: ReturnItem[];
  reason: string;
  refundMode: 'cash' | 'upi' | 'card' | 'credit_note';
  amount: number;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  createdBy: string;
  decidedBy?: string;
  decidedAt?: string;
  decisionNote?: string;
}

export interface Expense {
  id: ID;
  category: string;
  description: string;
  amount: number;
  mode: 'cash' | 'upi' | 'card' | 'bank';
  paidTo: string;
  date: string;
  reference?: string;
  createdBy: string;
}

export interface Staff {
  id: ID;
  name: string;
  email: string;
  phone: string;
  role: Role;
  active: boolean;
  joinedOn: string;
  lastLogin?: string;
}

export interface AuditLog {
  id: ID;
  at: string;
  user: string;
  role: Role | 'system';
  action: 'create' | 'update' | 'delete' | 'sale' | 'return' | 'approve' | 'reject' | 'verify' | 'adjust' | 'login' | 'logout' | 'payment' | 'settings';
  entity: string;
  entityId?: string;
  details: string;
}

export interface Settings {
  pharmacy: {
    name: string;
    address: string;
    city: string;
    state: string;
    pincode: string;
    phone: string;
    email: string;
    gstin: string;
    drugLicence: string;
    pharmacistInCharge: string;
  };
  tax: {
    inclusivePricing: boolean;
    defaultGstRate: GstRate;
  };
  invoice: {
    prefix: string;
    nextNumber: number;
    defaultFormat: 'a4' | 'thermal';
    footerNote: string;
    showHsn: boolean;
    showBatch: boolean;
  };
  inventory: {
    /** batches expiring within this many days cannot be sold */
    blockSaleWithinDays: number;
    allowLooseTablets: boolean;
  };
  notifications: {
    lowStock: boolean;
    expiry: boolean;
    payments: boolean;
    expiryWindowDays: 30 | 60 | 90;
  };
  expenseCategories: string[];
  permissions: Record<Role, Permission[]>;
}

export interface AppNotification {
  id: string;
  type: 'stock' | 'expiry' | 'payment';
  severity: 'info' | 'warning' | 'critical';
  title: string;
  message: string;
  link: string;
  at: string;
}

export interface SessionUser {
  id: ID;
  name: string;
  email: string;
  role: Role;
}
