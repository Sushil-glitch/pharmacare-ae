import { Router } from 'express';
import { BatchStatus, MovementType, type Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { requireAnyPerm, requireAuth, requirePerm } from '../middleware/auth.js';
import { writeAudit } from '../utils/audit.js';
import { asyncHandler, badRequest, notFound } from '../utils/errors.js';
import { serialize } from '../utils/format.js';
import { isExpired } from '../utils/pharmacy.js';
import { dateRangeFilter, listQuerySchema, parseSort } from '../utils/query.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/batches',
  requireAnyPerm('inventory', 'pos', 'expiry', 'reports'),
  asyncHandler(async (req, res) => {
    const q = listQuerySchema
      .extend({
        status: z.nativeEnum(BatchStatus).optional(),
        medicineId: z.string().optional(),
      })
      .parse(req.query);

    const where: Prisma.BatchWhereInput = {};
    if (q.status) where.status = q.status;
    if (q.medicineId) where.medicineId = q.medicineId;
    if (q.search) {
      where.OR = [
        { batchNo: { contains: q.search, mode: 'insensitive' } },
        { medicine: { name: { contains: q.search, mode: 'insensitive' } } },
      ];
    }
    const receivedAt = dateRangeFilter(q.from, q.to);
    if (receivedAt) where.receivedAt = receivedAt;

    const orderBy = parseSort(q.sort, ['expiryDate', 'receivedAt', 'quantity', 'batchNo'], 'expiryDate', 'asc');
    const [data, total] = await Promise.all([
      prisma.batch.findMany({
        where,
        orderBy,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      prisma.batch.count({ where }),
    ]);

    res.json(serialize({ data, total, page: q.page, pageSize: q.pageSize }));
  }),
);

router.get(
  '/movements',
  requireAnyPerm('inventory', 'expiry', 'reports'),
  asyncHandler(async (req, res) => {
    const q = listQuerySchema
      .extend({
        type: z.nativeEnum(MovementType).optional(),
        medicineId: z.string().optional(),
        batchId: z.string().optional(),
      })
      .parse(req.query);

    const where: Prisma.StockMovementWhereInput = {};
    if (q.type) where.type = q.type;
    if (q.medicineId) where.medicineId = q.medicineId;
    if (q.batchId) where.batchId = q.batchId;
    if (q.search) {
      where.OR = [
        { ref: { contains: q.search, mode: 'insensitive' } },
        { note: { contains: q.search, mode: 'insensitive' } },
        { by: { contains: q.search, mode: 'insensitive' } },
      ];
    }
    const at = dateRangeFilter(q.from, q.to);
    if (at) where.at = at;

    const orderBy = parseSort(q.sort, ['at', 'qty', 'type'], 'at', 'desc');
    const [data, total] = await Promise.all([
      prisma.stockMovement.findMany({
        where,
        orderBy,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      prisma.stockMovement.count({ where }),
    ]);

    res.json(serialize({ data, total, page: q.page, pageSize: q.pageSize }));
  }),
);

const adjustSchema = z.object({
  batchId: z.string().min(1, 'Batch is required'),
  delta: z.coerce.number().int('Adjustment must be a whole number').refine((v) => v !== 0, 'Adjustment must be non-zero'),
  reason: z.string().trim().min(1, 'Reason is required'),
});

router.post(
  '/adjustments',
  requirePerm('inventory.adjust'),
  asyncHandler(async (req, res) => {
    const { batchId, delta, reason } = adjustSchema.parse(req.body);
    const updated = await prisma.$transaction(async (tx) => {
      const batch = await tx.batch.findUnique({ where: { id: batchId } });
      if (!batch) throw notFound('Batch not found');
      if (batch.quantity + delta < 0) {
        throw badRequest(`Cannot reduce below zero. Available: ${batch.quantity}`);
      }
      const next = await tx.batch.update({
        where: { id: batchId },
        data: { quantity: { increment: delta } },
      });
      await tx.stockMovement.create({
        data: {
          medicineId: batch.medicineId,
          batchId: batch.id,
          type: 'adjustment',
          qty: delta,
          balance: next.quantity,
          note: reason,
          by: req.user!.name,
        },
      });
      await writeAudit(
        tx,
        req.user!,
        'adjust',
        'Batch',
        `${batch.batchNo}: ${delta > 0 ? '+' : ''}${delta} (${reason})`,
        batch.id,
      );
      return next;
    });
    res.json(serialize(updated));
  }),
);

const idsNoteSchema = z.object({
  ids: z.array(z.string().min(1)).min(1, 'Select at least one batch'),
  note: z.string().trim().min(1, 'Note is required'),
});

router.post(
  '/quarantine',
  requirePerm('inventory.adjust'),
  asyncHandler(async (req, res) => {
    const { ids, note } = idsNoteSchema.parse(req.body);
    await prisma.$transaction(async (tx) => {
      const batches = await tx.batch.findMany({ where: { id: { in: ids }, status: 'active' } });
      for (const b of batches) {
        await tx.batch.update({ where: { id: b.id }, data: { status: 'quarantined' } });
        await tx.stockMovement.create({
          data: {
            medicineId: b.medicineId,
            batchId: b.id,
            type: 'quarantine',
            qty: 0,
            balance: b.quantity,
            note,
            by: req.user!.name,
          },
        });
      }
      await writeAudit(tx, req.user!, 'update', 'Batch', `Quarantined ${batches.length} batch(es): ${note}`);
    });
    res.json({ ok: true });
  }),
);

router.post(
  '/restore',
  requirePerm('inventory.adjust'),
  asyncHandler(async (req, res) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.body);
    const updated = await prisma.$transaction(async (tx) => {
      const batch = await tx.batch.findUnique({ where: { id } });
      if (!batch) throw notFound('Batch not found');
      if (isExpired(batch)) throw badRequest('Expired batches cannot be released for sale');
      const next = await tx.batch.update({ where: { id }, data: { status: 'active' } });
      await tx.stockMovement.create({
        data: {
          medicineId: batch.medicineId,
          batchId: batch.id,
          type: 'adjustment',
          qty: 0,
          balance: batch.quantity,
          note: 'Released from quarantine',
          by: req.user!.name,
        },
      });
      await writeAudit(tx, req.user!, 'update', 'Batch', `Released ${batch.batchNo} from quarantine`, id);
      return next;
    });
    res.json(serialize(updated));
  }),
);

router.post(
  '/write-off',
  requirePerm('inventory.adjust'),
  asyncHandler(async (req, res) => {
    const { ids, note } = idsNoteSchema.parse(req.body);
    await prisma.$transaction(async (tx) => {
      const batches = await tx.batch.findMany({ where: { id: { in: ids }, quantity: { gt: 0 } } });
      for (const b of batches) {
        const q = b.quantity;
        await tx.batch.update({ where: { id: b.id }, data: { quantity: 0, status: 'written_off' } });
        await tx.stockMovement.create({
          data: {
            medicineId: b.medicineId,
            batchId: b.id,
            type: 'write_off',
            qty: -q,
            balance: 0,
            note,
            by: req.user!.name,
          },
        });
      }
      await writeAudit(tx, req.user!, 'adjust', 'Batch', `Wrote off ${batches.length} batch(es): ${note}`);
    });
    res.json({ ok: true });
  }),
);

export default router;
