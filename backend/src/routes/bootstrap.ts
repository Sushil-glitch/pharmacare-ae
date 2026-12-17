import { Router } from 'express';
import { prisma } from '../config/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { ensureCounter, ensureSettings } from '../utils/defaults.js';
import { asyncHandler } from '../utils/errors.js';
import { serialize } from '../utils/format.js';

const router = Router();

router.get(
  '/',
  requireAuth,
  asyncHandler(async (_req, res) => {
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
      prisma.medicine.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.batch.findMany({ orderBy: { expiryDate: 'asc' } }),
      prisma.stockMovement.findMany({ orderBy: { at: 'desc' }, take: 500 }),
      prisma.supplier.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.purchase.findMany({ include: { items: true }, orderBy: { createdAt: 'desc' } }),
      prisma.supplierPayment.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.supplierReturn.findMany({ include: { items: true }, orderBy: { createdAt: 'desc' } }),
      prisma.customer.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.customerPayment.findMany({ orderBy: { date: 'desc' } }),
      prisma.sale.findMany({
        include: {
          items: { include: { allocations: true }, orderBy: { itemIndex: 'asc' } },
          payments: true,
        },
        orderBy: { date: 'desc' },
      }),
      prisma.heldBill.findMany({ orderBy: { createdAt: 'desc' } }),
      prisma.prescription.findMany({
        include: { sales: { select: { id: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.saleReturn.findMany({ include: { items: true }, orderBy: { createdAt: 'desc' } }),
      prisma.expense.findMany({ orderBy: { date: 'desc' } }),
      prisma.staff.findMany({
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
      }),
      prisma.auditLog.findMany({ orderBy: { at: 'desc' }, take: 500 }),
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
