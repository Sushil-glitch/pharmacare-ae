import { Router } from 'express';
import { PrescriptionStatus, type Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { requireAuth, requirePerm } from '../middleware/auth.js';
import { writeAudit } from '../utils/audit.js';
import { ensureCounter } from '../utils/defaults.js';
import { asyncHandler, badRequest, conflict, notFound } from '../utils/errors.js';
import { pad, serialize } from '../utils/format.js';
import { dateRangeFilter, listQuerySchema, parseSort } from '../utils/query.js';

const router = Router();
router.use(requireAuth);

const rxSchema = z.object({
  patientName: z.string().trim().min(1, 'Patient name is required'),
  patientAge: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? null : Number(v)),
    z.number().int().min(0).max(150).nullable(),
  ),
  patientPhone: z.string().trim().optional().nullable(),
  doctorName: z.string().trim().min(1, 'Doctor name is required'),
  doctorRegNo: z.string().trim().min(1, 'Doctor registration number is required'),
  clinic: z.string().trim().optional().nullable(),
  issuedOn: z.string().trim().min(1, 'Issued date is required'),
  fileName: z.string().trim().optional().nullable(),
  fileUrl: z.string().trim().optional().nullable(),
  notes: z.string().trim().optional().nullable(),
});

router.get(
  '/',
  requirePerm('prescriptions'),
  asyncHandler(async (req, res) => {
    const q = listQuerySchema
      .extend({ status: z.nativeEnum(PrescriptionStatus).optional() })
      .parse(req.query);

    const where: Prisma.PrescriptionWhereInput = {};
    if (q.status) where.status = q.status;
    if (q.search) {
      where.OR = [
        { rxNo: { contains: q.search, mode: 'insensitive' } },
        { patientName: { contains: q.search, mode: 'insensitive' } },
        { doctorName: { contains: q.search, mode: 'insensitive' } },
        { patientPhone: { contains: q.search, mode: 'insensitive' } },
      ];
    }
    const createdAt = dateRangeFilter(q.from, q.to);
    if (createdAt) where.createdAt = createdAt;

    const orderBy = parseSort(q.sort, ['createdAt', 'issuedOn', 'rxNo'], 'createdAt', 'desc');
    const [rows, total] = await Promise.all([
      prisma.prescription.findMany({
        where,
        include: { sales: { select: { id: true } } },
        orderBy,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      prisma.prescription.count({ where }),
    ]);

    const data = rows.map(({ sales, ...rest }) => ({
      ...rest,
      saleIds: sales.map((s) => s.id),
    }));

    res.json(serialize({ data, total, page: q.page, pageSize: q.pageSize }));
  }),
);

router.post(
  '/',
  requirePerm('prescriptions'),
  asyncHandler(async (req, res) => {
    const input = rxSchema.parse(req.body);
    const created = await prisma.$transaction(async (tx) => {
      const counter = await ensureCounter(tx);
      const nextNo = counter.rx + 1;
      await tx.counter.update({ where: { id: 1 }, data: { rx: nextNo } });

      const rec = await tx.prescription.create({
        data: {
          rxNo: `RX-${pad(nextNo, 4)}`,
          patientName: input.patientName,
          patientAge: input.patientAge ?? null,
          patientPhone: input.patientPhone || null,
          doctorName: input.doctorName,
          doctorRegNo: input.doctorRegNo,
          clinic: input.clinic || null,
          issuedOn: input.issuedOn,
          fileName: input.fileName || null,
          fileUrl: input.fileUrl || null,
          notes: input.notes || null,
          status: 'pending',
        },
        include: { sales: { select: { id: true } } },
      });

      await writeAudit(
        tx,
        req.user!,
        'create',
        'Prescription',
        `${rec.rxNo} uploaded for ${rec.patientName}`,
        rec.id,
      );
      return { ...rec, saleIds: [] };
    });

    res.status(201).json(serialize(created));
  }),
);

router.put(
  '/:id',
  requirePerm('prescriptions'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const input = rxSchema.parse(req.body);
    const existing = await prisma.prescription.findUnique({ where: { id } });
    if (!existing) throw notFound('Prescription not found');
    if (existing.status !== 'pending') {
      throw badRequest('Only pending prescriptions can be edited');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const rec = await tx.prescription.update({
        where: { id },
        data: {
          patientName: input.patientName,
          patientAge: input.patientAge ?? null,
          patientPhone: input.patientPhone || null,
          doctorName: input.doctorName,
          doctorRegNo: input.doctorRegNo,
          clinic: input.clinic || null,
          issuedOn: input.issuedOn,
          fileName: input.fileName || null,
          fileUrl: input.fileUrl || null,
          notes: input.notes || null,
        },
        include: { sales: { select: { id: true } } },
      });
      await writeAudit(tx, req.user!, 'update', 'Prescription', `Updated ${rec.rxNo}`, rec.id);
      return { ...rec, saleIds: rec.sales.map((s) => s.id) };
    });
    res.json(serialize(updated));
  }),
);

router.post(
  '/:id/decide',
  requirePerm('prescriptions.verify'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const { status, remarks } = z
      .object({
        status: z.enum(['verified', 'rejected']),
        remarks: z.string().trim().optional(),
      })
      .parse(req.body);

    if (status === 'rejected' && !remarks) {
      throw badRequest('Add a reason for rejection');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.prescription.findUnique({ where: { id } });
      if (!existing) throw notFound('Prescription not found');
      if (existing.status !== 'pending') throw badRequest('Prescription already reviewed');

      const rec = await tx.prescription.update({
        where: { id },
        data: {
          status,
          remarks: remarks || null,
          verifiedBy: req.user!.name,
          verifiedAt: new Date(),
        },
        include: { sales: { select: { id: true } } },
      });

      await writeAudit(
        tx,
        req.user!,
        status === 'verified' ? 'verify' : 'reject',
        'Prescription',
        `${rec.rxNo} ${status}${remarks ? ` — ${remarks}` : ''}`,
        id,
      );
      return { ...rec, saleIds: rec.sales.map((s) => s.id) };
    });
    res.json(serialize(updated));
  }),
);

router.delete(
  '/:id',
  requirePerm('prescriptions'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const p = await prisma.prescription.findUnique({
      where: { id },
      include: { sales: { select: { id: true } } },
    });
    if (!p) throw notFound('Prescription not found');
    if (p.sales.length > 0) {
      throw conflict('Prescription is linked to invoices and cannot be deleted');
    }
    await prisma.$transaction(async (tx) => {
      await tx.prescription.delete({ where: { id } });
      await writeAudit(tx, req.user!, 'delete', 'Prescription', `Deleted ${p.rxNo}`, id);
    });
    res.json({ ok: true });
  }),
);

export default router;
