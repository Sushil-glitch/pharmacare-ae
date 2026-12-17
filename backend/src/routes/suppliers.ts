import { Router } from 'express';
import { SupplierReturnReason, type Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { requireAuth, requirePerm } from '../middleware/auth.js';
import { writeAudit } from '../utils/audit.js';
import { ensureCounter } from '../utils/defaults.js';
import { asyncHandler, badRequest, conflict, notFound } from '../utils/errors.js';
import { money, pad, round2, serialize, today, toNum } from '../utils/format.js';
import { dateRangeFilter, listQuerySchema, parseSort } from '../utils/query.js';

const router = Router();
router.use(requireAuth);

const supplierSchema = z.object({
  name: z.string().trim().min(1, 'Supplier name is required'),
  contactPerson: z.string().trim().min(1, 'Contact person is required'),
  phone: z.string().trim().min(1, 'Phone is required'),
  email: z.string().trim().email('Valid email is required'),
  gstin: z.string().trim().default(''),
  drugLicence: z.string().trim().default(''),
  address: z.string().trim().default(''),
  paymentTermsDays: z.coerce.number().int().min(0).default(30),
  active: z.boolean().default(true),
});

router.get(
  '/',
  requirePerm('suppliers'),
  asyncHandler(async (req, res) => {
    const q = listQuerySchema
      .extend({ active: z.enum(['true', 'false']).optional() })
      .parse(req.query);

    const where: Prisma.SupplierWhereInput = {};
    if (q.active !== undefined) where.active = q.active === 'true';
    if (q.search) {
      where.OR = [
        { name: { contains: q.search, mode: 'insensitive' } },
        { contactPerson: { contains: q.search, mode: 'insensitive' } },
        { gstin: { contains: q.search, mode: 'insensitive' } },
        { phone: { contains: q.search, mode: 'insensitive' } },
      ];
    }
    const createdAt = dateRangeFilter(q.from, q.to);
    if (createdAt) where.createdAt = createdAt;

    const orderBy = parseSort(q.sort, ['name', 'createdAt'], 'createdAt', 'desc');
    const [data, total] = await Promise.all([
      prisma.supplier.findMany({
        where,
        orderBy,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      prisma.supplier.count({ where }),
    ]);

    res.json(serialize({ data, total, page: q.page, pageSize: q.pageSize }));
  }),
);

router.post(
  '/',
  requirePerm('suppliers'),
  asyncHandler(async (req, res) => {
    const input = supplierSchema.parse(req.body);
    if (input.gstin) {
      const dupe = await prisma.supplier.findFirst({ where: { gstin: input.gstin } });
      if (dupe) throw conflict('GSTIN already registered for another supplier');
    }
    const created = await prisma.$transaction(async (tx) => {
      const rec = await tx.supplier.create({ data: input });
      await writeAudit(tx, req.user!, 'create', 'Supplier', `Added ${rec.name}`, rec.id);
      return rec;
    });
    res.status(201).json(serialize(created));
  }),
);

router.put(
  '/:id',
  requirePerm('suppliers'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const input = supplierSchema.parse(req.body);
    const existing = await prisma.supplier.findUnique({ where: { id } });
    if (!existing) throw notFound('Supplier not found');
    if (input.gstin) {
      const dupe = await prisma.supplier.findFirst({ where: { id: { not: id }, gstin: input.gstin } });
      if (dupe) throw conflict('GSTIN already registered for another supplier');
    }
    const updated = await prisma.$transaction(async (tx) => {
      const rec = await tx.supplier.update({ where: { id }, data: input });
      await writeAudit(tx, req.user!, 'update', 'Supplier', `Updated ${rec.name}`, rec.id);
      return rec;
    });
    res.json(serialize(updated));
  }),
);

router.delete(
  '/:id',
  requirePerm('suppliers'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const sup = await prisma.supplier.findUnique({ where: { id } });
    if (!sup) throw notFound('Supplier not found');
    const purchaseCount = await prisma.purchase.count({ where: { supplierId: id } });
    if (purchaseCount > 0) {
      throw conflict('Supplier has purchase history. Mark inactive instead.');
    }
    await prisma.$transaction(async (tx) => {
      await tx.supplier.delete({ where: { id } });
      await writeAudit(tx, req.user!, 'delete', 'Supplier', `Deleted ${sup.name}`, id);
    });
    res.json({ ok: true });
  }),
);

const supplierReturnSchema = z.object({
  reason: z.nativeEnum(SupplierReturnReason),
  items: z
    .array(
      z.object({
        batchId: z.string().min(1),
        qty: z.coerce.number().int().positive('Quantity must be greater than zero'),
      }),
    )
    .min(1, 'Select at least one batch'),
});

router.get(
  '/returns',
  requirePerm('suppliers'),
  asyncHandler(async (req, res) => {
    const q = listQuerySchema.parse(req.query);
    const where: Prisma.SupplierReturnWhereInput = {};
    if (q.search) {
      where.returnNo = { contains: q.search, mode: 'insensitive' };
    }
    const createdAt = dateRangeFilter(q.from, q.to);
    if (createdAt) where.createdAt = createdAt;

    const [data, total] = await Promise.all([
      prisma.supplierReturn.findMany({
        where,
        include: { items: true },
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      prisma.supplierReturn.count({ where }),
    ]);
    res.json(serialize({ data, total, page: q.page, pageSize: q.pageSize }));
  }),
);

router.post(
  '/:id/returns',
  requirePerm('suppliers'),
  asyncHandler(async (req, res) => {
    const supplierId = String(req.params.id);
    const input = supplierReturnSchema.parse(req.body);
    const sup = await prisma.supplier.findUnique({ where: { id: supplierId } });
    if (!sup) throw notFound('Supplier not found');

    const created = await prisma.$transaction(async (tx) => {
      const counter = await ensureCounter(tx);
      const nextNo = counter.sret + 1;
      const returnNo = `SRN-${pad(nextNo, 4)}`;

      const itemRows: { batchId: string; medicineId: string; qty: number; amount: number }[] = [];
      for (const it of input.items) {
        const b = await tx.batch.findUnique({
          where: { id: it.batchId },
          include: { medicine: true },
        });
        if (!b) throw notFound('Batch not found');
        if (it.qty <= 0 || it.qty > b.quantity) {
          throw badRequest(`Invalid quantity for batch ${b.batchNo}`);
        }
        const nextQty = b.quantity - it.qty;
        await tx.batch.update({
          where: { id: b.id },
          data: {
            quantity: nextQty,
            ...(nextQty === 0 ? { status: 'returned' } : {}),
          },
        });
        await tx.stockMovement.create({
          data: {
            medicineId: b.medicineId,
            batchId: b.id,
            type: 'supplier_return',
            qty: -it.qty,
            balance: nextQty,
            ref: returnNo,
            note: input.reason,
            by: req.user!.name,
          },
        });
        const amount = round2((it.qty / (b.medicine.unitsPerStrip || 1)) * toNum(b.purchasePrice));
        itemRows.push({ batchId: b.id, medicineId: b.medicineId, qty: it.qty, amount });
      }

      await tx.counter.update({ where: { id: 1 }, data: { sret: nextNo } });
      const total = round2(itemRows.reduce((a, x) => a + x.amount, 0));
      const rec = await tx.supplierReturn.create({
        data: {
          returnNo,
          supplierId,
          reason: input.reason,
          total,
          status: 'pending',
          date: today(),
          createdBy: req.user!.name,
          items: { create: itemRows },
        },
        include: { items: true },
      });

      await writeAudit(
        tx,
        req.user!,
        'return',
        'Supplier return',
        `${rec.returnNo} — ${itemRows.length} batch(es), ${money(total)}`,
        rec.id,
      );
      return rec;
    });

    res.status(201).json(serialize(created));
  }),
);

router.post(
  '/returns/:returnId/credit',
  requirePerm('suppliers'),
  asyncHandler(async (req, res) => {
    const returnId = String(req.params.returnId);
    const updated = await prisma.$transaction(async (tx) => {
      const r = await tx.supplierReturn.findUnique({ where: { id: returnId } });
      if (!r) throw notFound('Return not found');
      const next = await tx.supplierReturn.update({
        where: { id: returnId },
        data: { status: 'credited' },
        include: { items: true },
      });
      await writeAudit(tx, req.user!, 'update', 'Supplier return', `${r.returnNo} marked as credited`, returnId);
      return next;
    });
    res.json(serialize(updated));
  }),
);

export default router;
