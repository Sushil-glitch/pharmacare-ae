import { Router } from 'express';
import { prisma } from '../config/prisma.js';
import { getEffectivePermissions, requireAuth } from '../middleware/auth.js';
import { ensureCounter, ensureSettings } from '../utils/defaults.js';
import { asyncHandler } from '../utils/errors.js';
import { serialize } from '../utils/format.js';

const router = Router();

router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const role = req.user!.role;
    const perms = await getEffectivePermissions(role);
    const has = (...keys: string[]) => role === 'admin' || keys.some((k) => perms.has(k));

    const canMed = has('medicines', 'inventory', 'pos', 'expiry', 'reports', 'purchases');
    const canSup = has('suppliers', 'purchases', 'expiry', 'reports');
    const canPur = has('purchases', 'suppliers', 'reports');
    const canCust = has('customers', 'pos', 'reports', 'dashboard');
    const canSales = has('billing.history', 'pos', 'returns', 'reports', 'dashboard');
    const canRx = has('prescriptions', 'pos');
    const canRet = has('returns', 'returns.approve', 'reports');
    const canExp = has('expenses', 'reports');
    const canStaff = has('staff');
    const canAudit = has('audit');

    const [
      medicines,
      batches,
      movements,
      suppliers,
      purchases,
      supplierPayments,
      supplierReturns,
      customers,
      customerPayments,
      sales,
      heldBills,
      prescriptions,
      returns,
      expenses,
      staff,
      auditLogs,
      settings,
      counters,
      readNotifs,
    ] = await Promise.all([
      canMed ? prisma.medicine.findMany({ orderBy: { createdAt: 'desc' } }) : [],
      canMed ? prisma.batch.findMany({ orderBy: { expiryDate: 'asc' } }) : [],
      canMed ? prisma.stockMovement.findMany({ orderBy: { at: 'desc' }, take: 500 }) : [],
      canSup ? prisma.supplier.findMany({ orderBy: { createdAt: 'desc' } }) : [],
      canPur ? prisma.purchase.findMany({ include: { items: true }, orderBy: { createdAt: 'desc' } }) : [],
      canPur ? prisma.supplierPayment.findMany({ orderBy: { createdAt: 'desc' } }) : [],
      canSup ? prisma.supplierReturn.findMany({ include: { items: true }, orderBy: { createdAt: 'desc' } }) : [],
      canCust ? prisma.customer.findMany({ orderBy: { createdAt: 'desc' } }) : [],
      canCust ? prisma.customerPayment.findMany({ orderBy: { date: 'desc' } }) : [],
      canSales
        ? prisma.sale.findMany({
            include: {
              items: { include: { allocations: true }, orderBy: { itemIndex: 'asc' } },
              payments: true,
            },
            orderBy: { date: 'desc' },
          })
        : [],
      has('pos') ? prisma.heldBill.findMany({ orderBy: { createdAt: 'desc' } }) : [],
      canRx
        ? prisma.prescription.findMany({
            include: { sales: { select: { id: true } } },
            orderBy: { createdAt: 'desc' },
          })
        : [],
      canRet ? prisma.saleReturn.findMany({ include: { items: true }, orderBy: { createdAt: 'desc' } }) : [],
      canExp ? prisma.expense.findMany({ orderBy: { date: 'desc' } }) : [],
      canStaff
        ? prisma.staff.findMany({
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
              role: true,
              active: true,
              joinedOn: true,
              lastLogin: true,
            },
            orderBy: { joinedOn: 'asc' },
          })
        : [],
      canAudit ? prisma.auditLog.findMany({ orderBy: { at: 'desc' }, take: 500 }) : [],
      ensureSettings(prisma),
      ensureCounter(prisma),
      prisma.readNotification.findMany({ select: { id: true } }),
    ]);

    res.json(
      serialize({
        medicines,
        batches,
        movements,
        suppliers,
        purchases,
        supplierPayments,
        supplierReturns,
        customers,
        customerPayments,
        sales,
        heldBills,
        prescriptions: prescriptions.map(({ sales: rxSales, ...rest }) => ({
          ...rest,
          saleIds: rxSales.map((s) => s.id),
        })),
        returns,
        expenses,
        staff,
        auditLogs,
        settings: {
          pharmacy: settings.pharmacy,
          tax: settings.tax,
          invoice: settings.invoice,
          inventory: settings.inventory,
          notifications: settings.notifications,
          expenseCategories: settings.expenseCategories,
          permissions: settings.permissions,
        },
        counters: {
          sale: counters.sale,
          rx: counters.rx,
          ret: counters.ret,
          sret: counters.sret,
        },
        readNotifications: readNotifs.map((n) => n.id),
      }),
    );
  }),
);

export default router;
