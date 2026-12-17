import { Router } from 'express';
import { PaymentStatus, SupplierPaymentMode, type Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { requireAuth, requirePerm } from '../middleware/auth.js';
import { writeAudit } from '../utils/audit.js';
import { asyncHandler, badRequest, conflict, notFound } from '../utils/errors.js';
import { money, round2, serialize, today, toNum } from '../utils/format.js';
import { effectiveCost, paymentStatus, purchaseTotals } from '../utils/pharmacy.js';
import { dateRangeFilter, listQuerySchema, parseSort } from '../utils/query.js';

const router = Router();
router.use(requireAuth);

const purchaseItemSchema = z.object({
  medicineId: z.string().min(1),
  batchNo: z.string().trim().min(1, 'Batch number is required'),
  mfgDate: z.string().trim().min(1, 'Mfg date is required'),
  expiryDate: z.string().trim().min(1, 'Expiry date is required'),
  qty: z.coerce.number().int().positive('Quantity must be greater than zero'),
  freeQty: z.coerce.number().int().min(0).default(0),
  purchasePrice: z.coerce.number().positive('Purchase price must be positive'),
  mrp: z.coerce.number().positive('MRP must be positive'),
  sellingPrice: z.coerce.number().positive('Selling price must be positive'),
  gstRate: z.coerce.number().refine((v) => [0, 5, 12, 18].includes(v), 'GST rate must be 0, 5, 12, or 18'),
  discountPct: z.coerce.number().min(0).max(100).default(0),
});

const createPurchaseSchema = z.object({
  supplierId: z.string().min(1, 'Supplier is required'),
  invoiceNo: z.string().trim().min(1, 'Invoice number is required'),
  invoiceDate: z.string().trim().min(1, 'Invoice date is required'),
  items: z.array(purchaseItemSchema).min(1, 'Add at least one item'),
  paid: z.coerce.number().min(0).default(0),
  paymentMode: z.nativeEnum(SupplierPaymentMode).default('bank'),
  notes: z.string().trim().optional(),
});

router.get(
  '/',
  requirePerm('purchases'),
  asyncHandler(async (req, res) => {
    const q = listQuerySchema
      .extend({
        supplierId: z.string().optional(),
        paymentStatus: z.nativeEnum(PaymentStatus).optional(),
      })
      .parse(req.query);

    const where: Prisma.PurchaseWhereInput = {};
    if (q.supplierId) where.supplierId = q.supplierId;
    if (q.paymentStatus) where.paymentStatus = q.paymentStatus;
    if (q.search) {
      where.OR = [
        { invoiceNo: { contains: q.search, mode: 'insensitive' } },
        { supplier: { name: { contains: q.search, mode: 'insensitive' } } },
      ];
    }
    const createdAt = dateRangeFilter(q.from, q.to);
    if (createdAt) where.createdAt = createdAt;

    const orderBy = parseSort(q.sort, ['invoiceDate', 'createdAt', 'total'], 'createdAt', 'desc');
    const [data, total] = await Promise.all([
      prisma.purchase.findMany({
        where,
        include: { items: true },
        orderBy,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      prisma.purchase.count({ where }),
    ]);

    res.json(serialize({ data, total, page: q.page, pageSize: q.pageSize }));
  }),
);

router.post(
  '/',
  requirePerm('purchases'),
  asyncHandler(async (req, res) => {
    const input = createPurchaseSchema.parse(req.body);
    const sup = await prisma.supplier.findUnique({ where: { id: input.supplierId } });
    if (!sup) throw notFound('Supplier not found');

    const dupe = await prisma.purchase.findFirst({
      where: {
        supplierId: input.supplierId,
        invoiceNo: { equals: input.invoiceNo, mode: 'insensitive' },
      },
    });
    if (dupe) throw conflict(`Invoice ${input.invoiceNo} already recorded for ${sup.name}`);

    const currentToday = today();
    input.items.forEach((it, idx) => {
      if (it.expiryDate <= currentToday) throw badRequest(`Row ${idx + 1}: expiry must be in the future`);
      if (it.sellingPrice > it.mrp) throw badRequest(`Row ${idx + 1}: selling price cannot exceed MRP`);
    });

    const totals = purchaseTotals(input.items);
    const paid = round2(Math.min(Math.max(0, input.paid), totals.total));

    const created = await prisma.$transaction(async (tx) => {
      const rec = await tx.purchase.create({
        data: {
          invoiceNo: input.invoiceNo,
          supplierId: input.supplierId,
          invoiceDate: input.invoiceDate,
          subtotal: totals.subtotal,
          discount: totals.discount,
          taxTotal: totals.taxTotal,
          total: totals.total,
          paid,
          paymentStatus: paymentStatus(paid, totals.total),
          notes: input.notes,
          createdBy: req.user!.name,
          items: { create: input.items },
        },
        include: { items: true },
      });

      for (const it of input.items) {
        const med = await tx.medicine.findUnique({ where: { id: it.medicineId } });
        if (!med) throw notFound('Medicine not found');
        const qty = (it.qty + it.freeQty) * med.unitsPerStrip;

        const existingBatch = await tx.batch.findFirst({
          where: {
            medicineId: med.id,
            batchNo: { equals: it.batchNo, mode: 'insensitive' },
            status: 'active',
          },
        });
        if (existingBatch && existingBatch.expiryDate !== it.expiryDate) {
          throw conflict(`Batch ${it.batchNo} exists with a different expiry`);
        }

        const batch = existingBatch
          ? await tx.batch.update({
              where: { id: existingBatch.id },
              data: { quantity: { increment: qty } },
            })
          : await tx.batch.create({
              data: {
                medicineId: med.id,
                batchNo: it.batchNo,
                mfgDate: it.mfgDate,
                expiryDate: it.expiryDate,
                purchasePrice: effectiveCost(it),
                mrp: it.mrp,
                sellingPrice: it.sellingPrice,
                quantity: qty,
                supplierId: input.supplierId,
                purchaseId: rec.id,
                status: 'active',
              },
            });

        await tx.stockMovement.create({
          data: {
            medicineId: med.id,
            batchId: batch.id,
            type: 'purchase',
            qty,
            balance: batch.quantity,
            ref: rec.invoiceNo,
            by: req.user!.name,
          },
        });
      }

      if (paid > 0) {
        await tx.supplierPayment.create({
          data: {
            supplierId: input.supplierId,
            purchaseId: rec.id,
            amount: paid,
            mode: input.paymentMode,
            date: currentToday,
          },
        });
      }

      await writeAudit(
        tx,
        req.user!,
        'create',
        'Purchase',
        `Purchase ${rec.invoiceNo} from ${sup.name} — ${money(toNum(rec.total))} (${rec.items.length} items, stock added)`,
        rec.id,
      );
      return rec;
    });

    res.status(201).json(serialize(created));
  }),
);

const paymentSchema = z.object({
  supplierId: z.string().min(1),
  purchaseId: z.string().optional(),
  amount: z.coerce.number().positive('Amount must be greater than zero'),
  mode: z.nativeEnum(SupplierPaymentMode),
  reference: z.string().trim().optional(),
  date: z.string().trim().default(() => today()),
});

router.post(
  '/payments',
  requirePerm('purchases'),
  asyncHandler(async (req, res) => {
    const pay = paymentSchema.parse(req.body);
    const payment = await prisma.$transaction(async (tx) => {
      const targets = await tx.purchase.findMany({
        where: {
          supplierId: pay.supplierId,
          ...(pay.purchaseId ? { id: pay.purchaseId } : {}),
        },
        orderBy: { invoiceDate: 'asc' },
      });

      const unpaid = targets.filter((x) => toNum(x.paid) < toNum(x.total));
      const due = round2(unpaid.reduce((a, x) => a + toNum(x.total) - toNum(x.paid), 0));
      let remaining = round2(pay.amount);
      if (remaining > due + 0.005) {
        throw badRequest(`Amount exceeds outstanding ${money(due)}`);
      }

      for (const x of unpaid) {
        if (remaining <= 0) break;
        const pTotal = toNum(x.total);
        const pPaid = toNum(x.paid);
        const take = round2(Math.min(remaining, pTotal - pPaid));
        const nextPaid = round2(pPaid + take);
        await tx.purchase.update({
          where: { id: x.id },
          data: {
            paid: nextPaid,
            paymentStatus: paymentStatus(nextPaid, pTotal),
          },
        });
        remaining = round2(remaining - take);
      }

      const createdPay = await tx.supplierPayment.create({
        data: {
          supplierId: pay.supplierId,
          purchaseId: pay.purchaseId || null,
          amount: pay.amount,
          mode: pay.mode,
          reference: pay.reference || null,
          date: pay.date,
        },
      });

      await writeAudit(
        tx,
        req.user!,
        'payment',
        'Supplier',
        `Paid ${money(pay.amount)} via ${pay.mode}`,
        pay.supplierId,
      );
      return createdPay;
    });

    res.status(201).json(serialize(payment));
  }),
);

export default router;
