import { Router } from 'express';
import { PaymentMode, SaleStatus, SaleUnit, type Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { requireAnyPerm, requireAuth, requirePerm } from '../middleware/auth.js';
import { writeAudit } from '../utils/audit.js';
import { ensureCounter, ensureSettings } from '../utils/defaults.js';
import { asyncHandler, badRequest, conflict, notFound } from '../utils/errors.js';
import { money, pad, round2, serialize, toNum } from '../utils/format.js';
import { calcCart, type BatchLike, type MedicineLike, type SettingsLike } from '../utils/pharmacy.js';
import { dateRangeFilter, listQuerySchema, parseSort } from '../utils/query.js';

const router = Router();
router.use(requireAuth);

const cartLineSchema = z.object({
  key: z.string(),
  medicineId: z.string().min(1),
  unit: z.nativeEnum(SaleUnit),
  qty: z.coerce.number().int().positive(),
  batchId: z.string().nullable(),
  discountPct: z.coerce.number().min(0).max(100).default(0),
});

const cartSchema = z.object({
  id: z.string().min(1),
  lines: z.array(cartLineSchema).min(1, 'Cart is empty'),
  customerId: z.string().nullish(),
  customerName: z.string().default(''),
  customerPhone: z.string().nullish().default(''),
  doctorName: z.string().nullish().default(''),
  prescriptionId: z.string().nullish(),
  billDiscountType: z.enum(['pct', 'flat']).default('pct'),
  billDiscountValue: z.coerce.number().min(0).default(0),
});

const checkoutSchema = z.object({
  cart: cartSchema,
  payments: z
    .array(
      z.object({
        mode: z.nativeEnum(PaymentMode),
        amount: z.coerce.number().min(0),
        reference: z.string().optional(),
      }),
    )
    .min(1, 'At least one payment is required'),
});

router.get(
  '/',
  requireAnyPerm('billing.history', 'returns', 'reports'),
  asyncHandler(async (req, res) => {
    const q = listQuerySchema
      .extend({
        status: z.nativeEnum(SaleStatus).optional(),
        customerId: z.string().optional(),
      })
      .parse(req.query);

    const where: Prisma.SaleWhereInput = {};
    if (q.status) where.status = q.status;
    if (q.customerId) where.customerId = q.customerId;
    if (q.search) {
      where.OR = [
        { invoiceNo: { contains: q.search, mode: 'insensitive' } },
        { customerName: { contains: q.search, mode: 'insensitive' } },
        { customerPhone: { contains: q.search, mode: 'insensitive' } },
      ];
    }
    const date = dateRangeFilter(q.from, q.to);
    if (date) where.date = date;

    const orderBy = parseSort(q.sort, ['date', 'total', 'invoiceNo'], 'date', 'desc');
    const [data, total] = await Promise.all([
      prisma.sale.findMany({
        where,
        include: {
          items: { include: { allocations: true }, orderBy: { itemIndex: 'asc' } },
          payments: true,
        },
        orderBy,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      prisma.sale.count({ where }),
    ]);

    res.json(serialize({ data, total, page: q.page, pageSize: q.pageSize }));
  }),
);

router.post(
  '/',
  requirePerm('pos'),
  asyncHandler(async (req, res) => {
    const { cart, payments } = checkoutSchema.parse(req.body);

    const created = await prisma.$transaction(async (tx) => {
      const existingSale = await tx.sale.findUnique({ where: { cartId: cart.id } });
      if (existingSale) throw conflict('This bill has already been completed');

      const [settingsRow, counterRow, medRows, batchRows] = await Promise.all([
        ensureSettings(tx),
        ensureCounter(tx),
        tx.medicine.findMany({ where: { id: { in: cart.lines.map((l) => l.medicineId) } } }),
        tx.batch.findMany({ where: { medicineId: { in: cart.lines.map((l) => l.medicineId) }, status: 'active' } }),
      ]);

      const settingsLike: SettingsLike = {
        tax: settingsRow.tax as SettingsLike['tax'],
        inventory: settingsRow.inventory as SettingsLike['inventory'],
      };
      const meds: MedicineLike[] = medRows.map((m) => ({ ...m, mrp: toNum(m.mrp) }));
      const batches: BatchLike[] = batchRows.map((b) => ({
        ...b,
        purchasePrice: toNum(b.purchasePrice),
        mrp: toNum(b.mrp),
        sellingPrice: toNum(b.sellingPrice),
        receivedAt: b.receivedAt.toISOString(),
      }));

      const t = calcCart(
        {
          ...cart,
          customerId: cart.customerId ?? undefined,
          customerPhone: cart.customerPhone ?? undefined,
          doctorName: cart.doctorName ?? undefined,
          prescriptionId: cart.prescriptionId ?? undefined,
        },
        meds,
        batches,
        settingsLike,
      );
      const firstErr = t.lines.find((l) => l.error);
      if (firstErr) {
        throw badRequest(`${firstErr.medicine?.name ?? 'Item'}: ${firstErr.error}`);
      }

      if (t.rxRequired) {
        if (!cart.prescriptionId) throw badRequest('Prescription required for scheduled medicines');
        const rx = await tx.prescription.findUnique({ where: { id: cart.prescriptionId } });
        if (!rx) throw badRequest('Prescription required for scheduled medicines');
        if (rx.status !== 'verified') throw badRequest('Prescription has not been verified by a pharmacist');
      }

      const paidTotal = round2(payments.reduce((a, p) => a + p.amount, 0));
      if (paidTotal + 0.005 < t.total) {
        throw badRequest(`Payment short by ${money(t.total - paidTotal)}`);
      }
      const cashPaid = payments.filter((p) => p.mode === 'cash').reduce((a, p) => a + p.amount, 0);
      const change = round2(paidTotal - t.total);
      if (change > cashPaid + 0.005) {
        throw badRequest('Only cash payments can exceed the bill amount');
      }

      const creditAmt = round2(payments.filter((p) => p.mode === 'credit').reduce((a, p) => a + p.amount, 0));
      let custId: string | null = null;
      if (cart.customerId) {
        const cust = await tx.customer.findUnique({ where: { id: cart.customerId } });
        if (!cust) throw notFound('Customer not found');
        custId = cust.id;
        if (creditAmt > 0) {
          const bal = toNum(cust.creditBalance);
          const lim = toNum(cust.creditLimit);
          if (bal + creditAmt > lim + 0.005) {
            throw badRequest(`Credit limit exceeded. Available: ${money(lim - bal)}`);
          }
          await tx.customer.update({
            where: { id: cust.id },
            data: { creditBalance: round2(bal + creditAmt) },
          });
        }
      } else if (creditAmt > 0) {
        throw badRequest('Select a registered customer for credit sales');
      }

      const invSettings = settingsRow.invoice as { prefix: string; nextNumber: number } & Record<string, unknown>;
      const no = invSettings.nextNumber;
      const invoiceNo = `${invSettings.prefix}${pad(no)}`;

      await tx.settings.update({
        where: { id: 1 },
        data: { invoice: { ...invSettings, nextNumber: no + 1 } },
      });
      await tx.counter.update({
        where: { id: 1 },
        data: { sale: counterRow.sale + 1 },
      });

      for (const l of t.lines) {
        for (const a of l.allocations) {
          const b = await tx.batch.findUnique({ where: { id: a.batchId } });
          if (!b || b.quantity < a.baseQty) {
            throw conflict(`Insufficient stock in batch ${a.batchNo}`);
          }
          const updatedBatch = await tx.batch.update({
            where: { id: a.batchId },
            data: { quantity: { decrement: a.baseQty } },
          });
          await tx.stockMovement.create({
            data: {
              medicineId: b.medicineId,
              batchId: b.id,
              type: 'sale',
              qty: -a.baseQty,
              balance: updatedBatch.quantity,
              ref: invoiceNo,
              by: req.user!.name,
            },
          });
        }
      }

      const sale = await tx.sale.create({
        data: {
          invoiceNo,
          cartId: cart.id,
          customerId: custId,
          customerName: cart.customerName.trim() || 'Walk-in Customer',
          customerPhone: cart.customerPhone || null,
          doctorName: cart.doctorName || null,
          prescriptionId: cart.prescriptionId || null,
          gross: t.gross,
          itemDiscount: t.itemDiscount,
          billDiscount: t.billDiscount,
          taxable: t.taxable,
          cgst: t.cgst,
          sgst: t.sgst,
          roundOff: t.roundOff,
          total: t.total,
          change,
          status: creditAmt > 0 ? 'credit' : 'paid',
          cashier: req.user!.name,
          payments: {
            create: payments
              .filter((p) => p.amount > 0)
              .map((p) => ({ mode: p.mode, amount: p.amount, reference: p.reference || null })),
          },
          items: {
            create: t.lines.map((l, idx) => {
              const m = l.medicine!;
              return {
                itemIndex: idx,
                medicineId: m.id,
                name: m.name,
                hsn: m.hsn,
                schedule: m.schedule,
                unit: l.line.unit,
                qty: l.line.qty,
                baseQty: l.baseQty,
                mrp: m.mrp,
                gross: l.gross,
                discountPct: l.line.discountPct,
                discount: l.discount,
                taxable: l.taxable,
                gstRate: m.gstRate,
                tax: l.tax,
                net: l.net,
                cost: l.cost,
                returnedBaseQty: 0,
                allocations: {
                  create: l.allocations.map((a) => ({
                    batchId: a.batchId,
                    batchNo: a.batchNo,
                    expiryDate: a.expiryDate,
                    baseQty: a.baseQty,
                    unitPrice: a.unitPrice,
                    unitCost: a.unitCost,
                  })),
                },
              };
            }),
          },
        },
        include: {
          items: { include: { allocations: true }, orderBy: { itemIndex: 'asc' } },
          payments: true,
        },
      });

      await tx.heldBill.deleteMany({ where: { cartId: cart.id } });
      await writeAudit(
        tx,
        req.user!,
        'sale',
        'Sale',
        `Invoice ${invoiceNo} — ${money(toNum(sale.total))} (${payments.map((p) => p.mode).join(' + ')})`,
        sale.id,
      );
      return sale;
    });

    res.status(201).json(serialize(created));
  }),
);

router.get(
  '/held',
  requirePerm('pos'),
  asyncHandler(async (_req, res) => {
    const bills = await prisma.heldBill.findMany({ orderBy: { createdAt: 'desc' } });
    res.json(serialize(bills));
  }),
);

router.post(
  '/held',
  requirePerm('pos'),
  asyncHandler(async (req, res) => {
    const { cart, label } = z
      .object({
        cart: cartSchema,
        label: z.string().trim().optional(),
      })
      .parse(req.body);

    const existingCount = await prisma.heldBill.count();
    const bill = await prisma.heldBill.upsert({
      where: { cartId: cart.id },
      update: {
        label: label || `Bill ${existingCount}`,
        cart: cart as unknown as Prisma.InputJsonValue,
      },
      create: {
        cartId: cart.id,
        label: label || `Bill ${existingCount + 1}`,
        cart: cart as unknown as Prisma.InputJsonValue,
      },
    });
    res.status(201).json(serialize(bill));
  }),
);

router.delete(
  '/held/:id',
  requirePerm('pos'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    await prisma.heldBill.deleteMany({ where: { id } });
    res.json({ ok: true });
  }),
);

export default router;
