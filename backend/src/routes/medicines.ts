import { Router } from 'express';
import { DosageForm, Schedule, type Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { requireAnyPerm, requireAuth, requirePerm } from '../middleware/auth.js';
import { writeAudit } from '../utils/audit.js';
import { asyncHandler, conflict, notFound } from '../utils/errors.js';
import { serialize } from '../utils/format.js';
import { dateRangeFilter, listQuerySchema, parseSort } from '../utils/query.js';
import { today } from '../utils/format.js';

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
  requireAnyPerm('medicines', 'inventory', 'pos', 'purchases'),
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
  requireAnyPerm('medicines', 'inventory', 'pos', 'purchases'),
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

const bulkMedicineSchema = medicineSchema.extend({
  openingStrips: z.coerce.number().int().min(0).default(0),
  batchNo: z.string().trim().optional(),
  expiryDate: z.string().trim().optional(),
  purchasePrice: z.coerce.number().min(0).optional(),
});

router.post(
  '/bulk',
  requirePerm('medicines'),
  asyncHandler(async (req, res) => {
    const { items } = z
      .object({
        items: z
          .array(bulkMedicineSchema)
          .min(1, 'Provide at least one medicine')
          .max(1000, 'Maximum 1000 medicines per import'),
      })
      .parse(req.body);

    const existing = await prisma.medicine.findMany({
      select: { id: true, name: true, barcode: true, unitsPerStrip: true, mrp: true },
    });
    const byName = new Map(existing.map((m) => [m.name.toLowerCase(), m]));
    const byBarcode = new Map(existing.map((m) => [m.barcode, m]));

    const defaultExpiry = new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10);
    const currentToday = today();

    let imported = 0;
    let batchesAdded = 0;
    const skipped: { index: number; name: string; reason: string }[] = [];

    await prisma.$transaction(async (tx) => {
      for (let idx = 0; idx < items.length; idx++) {
        const it = items[idx];
        const { openingStrips, batchNo, expiryDate, purchasePrice, ...medData } = it;
        const nameKey = medData.name.toLowerCase();
        const existingMed = byName.get(nameKey) ?? byBarcode.get(medData.barcode);

        if (existingMed && openingStrips <= 0) {
          skipped.push({
            index: idx,
            name: medData.name,
            reason: byName.has(nameKey) ? 'Duplicate medicine name' : 'Duplicate barcode',
          });
          continue;
        }

        let medId: string;
        let unitsPerStrip: number;
        let mrpNum: number;

        if (existingMed) {
          medId = existingMed.id;
          unitsPerStrip = existingMed.unitsPerStrip;
          mrpNum = Number(existingMed.mrp);
        } else {
          const created = await tx.medicine.create({
            data: { ...medData, rack: medData.rack || null },
          });
          medId = created.id;
          unitsPerStrip = created.unitsPerStrip;
          mrpNum = Number(created.mrp);
          byName.set(nameKey, { id: created.id, name: created.name, barcode: created.barcode, unitsPerStrip, mrp: created.mrp });
          byBarcode.set(created.barcode, { id: created.id, name: created.name, barcode: created.barcode, unitsPerStrip, mrp: created.mrp });
          imported += 1;
        }

        if (openingStrips > 0) {
          const baseQty = openingStrips * unitsPerStrip;
          const bNo = batchNo?.trim() || `OP-${String(idx + 1).padStart(3, '0')}`;
          const exp = expiryDate && expiryDate > currentToday ? expiryDate : defaultExpiry;
          const pPrice = purchasePrice && purchasePrice > 0 ? purchasePrice : Math.round(mrpNum * 0.7 * 100) / 100;

          const existingBatch = await tx.batch.findFirst({
            where: { medicineId: medId, batchNo: bNo, status: 'active' },
          });

          if (existingBatch) {
            const updatedBatch = await tx.batch.update({
              where: { id: existingBatch.id },
              data: { quantity: { increment: baseQty } },
            });
            await tx.stockMovement.create({
              data: {
                medicineId: medId,
                batchId: updatedBatch.id,
                type: 'opening',
                qty: baseQty,
                balance: updatedBatch.quantity,
                ref: 'BULK-IMPORT',
                by: req.user!.name,
              },
            });
          } else {
            const createdBatch = await tx.batch.create({
              data: {
                medicineId: medId,
                batchNo: bNo,
                mfgDate: currentToday,
                expiryDate: exp,
                purchasePrice: pPrice,
                mrp: mrpNum,
                sellingPrice: mrpNum,
                quantity: baseQty,
                status: 'active',
              },
            });
            await tx.stockMovement.create({
              data: {
                medicineId: medId,
                batchId: createdBatch.id,
                type: 'opening',
                qty: baseQty,
                balance: createdBatch.quantity,
                ref: 'BULK-IMPORT',
                by: req.user!.name,
              },
            });
          }
          batchesAdded += 1;
        }
      }

      if (imported > 0 || batchesAdded > 0) {
        await writeAudit(
          tx,
          req.user!,
          'create',
          'Medicine',
          `Bulk imported ${imported} medicine(s) and ${batchesAdded} opening batch(es)${skipped.length ? ` (${skipped.length} skipped)` : ''}`,
        );
      }
    });

    res.status(201).json({
      imported,
      batchesAdded,
      skipped: skipped.length,
      errors: skipped,
    });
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
