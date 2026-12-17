import { Router } from 'express';
import { ItemCondition, RefundMode, SaleReturnStatus, type Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { requireAuth, requirePerm } from '../middleware/auth.js';
import { writeAudit } from '../utils/audit.js';
import { ensureCounter } from '../utils/defaults.js';
import { asyncHandler, badRequest, notFound } from '../utils/errors.js';
import { money, pad, round2, serialize, toNum } from '../utils/format.js';
import { isExpired } from '../utils/pharmacy.js';
import { dateRangeFilter, listQuerySchema, parseSort } from '../utils/query.js';

const router = Router();
router.use(requireAuth);

const createReturnSchema = z.object({
  saleId: z.string().min(1),
  invoiceNo: z.string().optional(),
  customerName: z.string().optional(),
  reason: z.string().trim().min(1, 'Reason is required'),
  refundMode: z.nativeEnum(RefundMode),
  items: z
    .array(
      z.object({
        itemIndex: z.coerce.number().int().min(0),
        medicineId: z.string().min(1),
        name: z.string().min(1),
        baseQty: z.coerce.number().int().min(0),
        amount: z.coerce.number().min(0).optional(),
        condition: z.nativeEnum(ItemCondition).default('resellable'),
      }),
    )
    .min(1),
});

router.get(
  '/',
  requirePerm('returns'),
  asyncHandler(async (req, res) => {
    const q = listQuerySchema
      .extend({ status: z.nativeEnum(SaleReturnStatus).optional() })
      .parse(req.query);

    const where: Prisma.SaleReturnWhereInput = {};
    if (q.status) where.status = q.status;
    if (q.search) {
      where.OR = [
        { returnNo: { contains: q.search, mode: 'insensitive' } },
        { invoiceNo: { contains: q.search, mode: 'insensitive' } },
        { customerName: { contains: q.search, mode: 'insensitive' } },
      ];
    }
    const createdAt = dateRangeFilter(q.from, q.to);
    if (createdAt) where.createdAt = createdAt;

    const orderBy = parseSort(q.sort, ['createdAt', 'amount', 'returnNo'], 'createdAt', 'desc');
    const [data, total] = await Promise.all([
      prisma.saleReturn.findMany({
        where,
        include: { items: true },
        orderBy,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      prisma.saleReturn.count({ where }),
    ]);

    res.json(serialize({ data, total, page: q.page, pageSize: q.pageSize }));
  }),
);

router.post(
  '/',
  requirePerm('returns'),
  asyncHandler(async (req, res) => {
    const input = createReturnSchema.parse(req.body);
    const items = input.items.filter((i) => i.baseQty > 0);
    if (!items.length) throw badRequest('Select at least one item to return');

    const created = await prisma.$transaction(async (tx) => {
      const sale = await tx.sale.findUnique({
        where: { id: input.saleId },
        include: { items: { orderBy: { itemIndex: 'asc' } } },
      });
      if (!sale) throw notFound('Invoice not found');

      const pendingReturns = await tx.saleReturn.findMany({
        where: { saleId: sale.id, status: 'pending' },
        include: { items: true },
      });

      const computedItems = items.map((it) => {
        const si = sale.items[it.itemIndex];
        if (!si) throw badRequest(`Invalid item index ${it.itemIndex}`);
        const pendingQty = pendingReturns
          .flatMap((r) => r.items)
          .filter((x) => x.itemIndex === it.itemIndex)
          .reduce((a, x) => a + x.baseQty, 0);
        const max = si.baseQty - si.returnedBaseQty - pendingQty;
        if (it.baseQty > max) {
          throw badRequest(`${si.name}: only ${max} unit(s) can be returned`);
        }
        const amount = round2((toNum(si.net) / si.baseQty) * it.baseQty);
        return {
          itemIndex: it.itemIndex,
          medicineId: si.medicineId,
          name: si.name,
          baseQty: it.baseQty,
          amount,
          condition: it.condition,
        };
      });

      const amount = round2(computedItems.reduce((a, x) => a + x.amount, 0));
      const totalReturnable = sale.items.reduce((a, x) => a + x.baseQty - x.returnedBaseQty, 0);
      const qty = computedItems.reduce((a, x) => a + x.baseQty, 0);

      const counter = await ensureCounter(tx);
      const nextNo = counter.ret + 1;
      await tx.counter.update({ where: { id: 1 }, data: { ret: nextNo } });

      const rec = await tx.saleReturn.create({
        data: {
          returnNo: `RET-${pad(nextNo, 4)}`,
          saleId: sale.id,
          invoiceNo: sale.invoiceNo,
          customerName: sale.customerName,
          type: qty >= totalReturnable ? 'full' : 'partial',
          reason: input.reason,
          refundMode: input.refundMode,
          amount,
          status: 'pending',
          createdBy: req.user!.name,
          items: { create: computedItems },
        },
        include: { items: true },
      });

      await writeAudit(
        tx,
        req.user!,
        'return',
        'Return',
        `${rec.returnNo} raised for ${sale.invoiceNo} — ${money(amount)}`,
        rec.id,
      );
      return rec;
    });

    res.status(201).json(serialize(created));
  }),
);

router.post(
  '/:id/approve',
  requirePerm('returns.approve'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const { inspected, note } = z
      .object({
        inspected: z.array(z.nativeEnum(ItemCondition)).default([]),
        note: z.string().trim().optional(),
      })
      .parse(req.body);

    const updated = await prisma.$transaction(async (tx) => {
      const r = await tx.saleReturn.findUnique({
        where: { id },
        include: { items: true },
      });
      if (!r) throw notFound('Return not found');
      if (r.status !== 'pending') throw badRequest('Return already processed');

      const sale = await tx.sale.findUnique({
        where: { id: r.saleId },
        include: {
          items: { include: { allocations: true }, orderBy: { itemIndex: 'asc' } },
        },
      });
      if (!sale) throw notFound('Invoice not found');

      for (let idx = 0; idx < r.items.length; idx++) {
        const it = r.items[idx];
        const condition = inspected[idx] ?? it.condition;
        if (condition !== it.condition) {
          await tx.returnItem.update({ where: { id: it.id }, data: { condition } });
        }

        const si = sale.items[it.itemIndex];
        await tx.saleItem.update({
          where: { id: si.id },
          data: { returnedBaseQty: { increment: it.baseQty } },
        });
        si.returnedBaseQty += it.baseQty;

        if (condition !== 'resellable') continue;

        let left = it.baseQty;
        for (const a of [...si.allocations].reverse()) {
          if (left <= 0) break;
          const b = await tx.batch.findUnique({ where: { id: a.batchId } });
          if (!b || isExpired(b)) continue;
          const q = Math.min(left, a.baseQty);
          const nextQty = b.quantity + q;
          await tx.batch.update({
            where: { id: b.id },
            data: {
              quantity: nextQty,
              ...(b.status === 'returned' || b.status === 'written_off' ? { status: 'active' } : {}),
            },
          });
          await tx.stockMovement.create({
            data: {
              medicineId: b.medicineId,
              batchId: b.id,
              type: 'sale_return',
              qty: q,
              balance: nextQty,
              ref: r.returnNo,
              note: 'Customer return — inspected resellable',
              by: req.user!.name,
            },
          });
          left -= q;
        }
      }

      const fully = sale.items.every((x) => x.returnedBaseQty >= x.baseQty);
      await tx.sale.update({
        where: { id: sale.id },
        data: { status: fully ? 'returned' : 'partially_returned' },
      });

      if (r.refundMode === 'credit_note' && sale.customerId) {
        const cust = await tx.customer.findUnique({ where: { id: sale.customerId } });
        if (cust) {
          await tx.customer.update({
            where: { id: cust.id },
            data: { creditBalance: round2(Math.max(0, toNum(cust.creditBalance) - toNum(r.amount))) },
          });
        }
      }

      const next = await tx.saleReturn.update({
        where: { id },
        data: {
          status: 'approved',
          decidedBy: req.user!.name,
          decidedAt: new Date(),
          decisionNote: note || null,
        },
        include: { items: true },
      });

      await writeAudit(
        tx,
        req.user!,
        'approve',
        'Return',
        `${r.returnNo} approved — refund ${money(toNum(r.amount))} via ${r.refundMode.replace('_', ' ')}`,
        id,
      );
      return next;
    });

    res.json(serialize(updated));
  }),
);

router.post(
  '/:id/reject',
  requirePerm('returns.approve'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const { note } = z.object({ note: z.string().trim().min(1, 'Add a reason for rejection') }).parse(req.body);

    const updated = await prisma.$transaction(async (tx) => {
      const r = await tx.saleReturn.findUnique({ where: { id } });
      if (!r) throw notFound('Return not found');
      if (r.status !== 'pending') throw badRequest('Return already processed');

      const next = await tx.saleReturn.update({
        where: { id },
        data: {
          status: 'rejected',
          decidedBy: req.user!.name,
          decidedAt: new Date(),
          decisionNote: note,
        },
        include: { items: true },
      });
      await writeAudit(tx, req.user!, 'reject', 'Return', `${r.returnNo} rejected — ${note}`, id);
      return next;
    });

    res.json(serialize(updated));
  }),
);

export default router;
