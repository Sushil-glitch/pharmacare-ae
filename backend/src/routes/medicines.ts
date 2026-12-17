import { Router } from 'express';
import { DosageForm, Schedule, type Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { requireAuth, requirePerm } from '../middleware/auth.js';
import { writeAudit } from '../utils/audit.js';
import { asyncHandler, conflict, notFound } from '../utils/errors.js';
import { serialize } from '../utils/format.js';
import { dateRangeFilter, listQuerySchema, parseSort } from '../utils/query.js';

const router = Router();
router.use(requireAuth);

const medicineSchema = z.object({
  name: z.string().trim().min(1, 'Medicine name is required'),
  genericName: z.string().trim().min(1, 'Generic name is required'),
  manufacturer: z.string().trim().min(1, 'Manufacturer is required'),
  category: z.string().trim().min(1, 'Category is required'),
  form: z.nativeEnum(DosageForm),
  hsn: z.string().trim().min(1, 'HSN code is required'),
  barcode: z.string().trim().min(1, 'Barcode is required'),
  mrp: z.coerce.number().positive('MRP must be greater than zero'),
  gstRate: z.coerce.number().refine((v) => [0, 5, 12, 18].includes(v), 'GST rate must be 0, 5, 12, or 18'),
  unitsPerStrip: z.coerce.number().int().min(1, 'Units per strip must be at least 1'),
  stripsPerBox: z.coerce.number().int().min(1, 'Strips per box must be at least 1'),
  schedule: z.nativeEnum(Schedule),
  reorderLevel: z.coerce.number().int().min(0, 'Reorder level cannot be negative'),
  rack: z.string().trim().optional().nullable(),
  active: z.boolean().default(true),
});

router.get(
  '/',
  requirePerm('medicines'),
  asyncHandler(async (req, res) => {
    const q = listQuerySchema
      .extend({
        schedule: z.nativeEnum(Schedule).optional(),
        category: z.string().trim().optional(),
        active: z.enum(['true', 'false']).optional(),
      })
      .parse(req.query);

    const where: Prisma.MedicineWhereInput = {};
    if (q.search) {
      where.OR = [
        { name: { contains: q.search, mode: 'insensitive' } },
        { genericName: { contains: q.search, mode: 'insensitive' } },
        { manufacturer: { contains: q.search, mode: 'insensitive' } },
        { barcode: { contains: q.search, mode: 'insensitive' } },
      ];
    }
    if (q.schedule) where.schedule = q.schedule;
    if (q.category) where.category = q.category;
    if (q.active !== undefined) where.active = q.active === 'true';
    const createdAt = dateRangeFilter(q.from, q.to);
    if (createdAt) where.createdAt = createdAt;

    const orderBy = parseSort(q.sort, ['name', 'mrp', 'createdAt', 'category'], 'createdAt', 'desc');
    const [data, total] = await Promise.all([
      prisma.medicine.findMany({
        where,
        orderBy,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      prisma.medicine.count({ where }),
    ]);

    res.json(serialize({ data, total, page: q.page, pageSize: q.pageSize }));
  }),
);

router.get(
  '/:id',
  requirePerm('medicines'),
  asyncHandler(async (req, res) => {
    const med = await prisma.medicine.findUnique({ where: { id: String(req.params.id) } });
    if (!med) throw notFound('Medicine not found');
    res.json(serialize(med));
  }),
);

async function checkDuplicates(name: string, barcode: string, excludeId?: string) {
  const dupe = await prisma.medicine.findFirst({
    where: {
      ...(excludeId ? { id: { not: excludeId } } : {}),
      OR: [{ barcode }, { name: { equals: name, mode: 'insensitive' } }],
    },
  });
  if (dupe) {
    throw conflict(
      dupe.barcode === barcode
        ? `Barcode already used by ${dupe.name}`
        : 'A medicine with this name already exists',
    );
  }
}

router.post(
  '/',
  requirePerm('medicines'),
  asyncHandler(async (req, res) => {
    const input = medicineSchema.parse(req.body);
    await checkDuplicates(input.name, input.barcode);
    const created = await prisma.$transaction(async (tx) => {
      const rec = await tx.medicine.create({
        data: { ...input, rack: input.rack || null },
      });
      await writeAudit(tx, req.user!, 'create', 'Medicine', `Added ${rec.name}`, rec.id);
      return rec;
    });
    res.status(201).json(serialize(created));
  }),
);

router.put(
  '/:id',
  requirePerm('medicines'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const input = medicineSchema.parse(req.body);
    const existing = await prisma.medicine.findUnique({ where: { id } });
    if (!existing) throw notFound('Medicine not found');
    await checkDuplicates(input.name, input.barcode, id);

    const updated = await prisma.$transaction(async (tx) => {
      const rec = await tx.medicine.update({
        where: { id },
        data: { ...input, rack: input.rack || null },
      });
      await writeAudit(tx, req.user!, 'update', 'Medicine', `Updated ${rec.name}`, rec.id);
      return rec;
    });
    res.json(serialize(updated));
  }),
);

router.delete(
  '/:id',
  requirePerm('medicines'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const med = await prisma.medicine.findUnique({ where: { id } });
    if (!med) throw notFound('Medicine not found');
    const batchCount = await prisma.batch.count({ where: { medicineId: id } });
    if (batchCount > 0) {
      throw conflict('Medicine has stock history. Mark it inactive instead.');
    }

    await prisma.$transaction(async (tx) => {
      await tx.medicine.delete({ where: { id } });
      await writeAudit(tx, req.user!, 'delete', 'Medicine', `Deleted ${med.name}`, id);
    });
    res.json({ ok: true });
  }),
);

export default router;
