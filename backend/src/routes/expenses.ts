import { Router } from 'express';
import { ExpenseMode, type Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { requireAuth, requirePerm } from '../middleware/auth.js';
import { writeAudit } from '../utils/audit.js';
import { asyncHandler, notFound } from '../utils/errors.js';
import { money, serialize, toNum } from '../utils/format.js';
import { listQuerySchema, parseSort, stringDateRangeFilter } from '../utils/query.js';

const router = Router();
router.use(requireAuth);

const expenseSchema = z.object({
  category: z.string().trim().min(1, 'Category is required'),
  description: z.string().trim().min(1, 'Description is required'),
  amount: z.coerce.number().positive('Amount must be greater than zero'),
  mode: z.nativeEnum(ExpenseMode),
  paidTo: z.string().trim().min(1, 'Paid to is required'),
  date: z.string().trim().min(1, 'Date is required'),
  reference: z.string().trim().optional().nullable(),
});

router.get(
  '/',
  requirePerm('expenses'),
  asyncHandler(async (req, res) => {
    const q = listQuerySchema
      .extend({ category: z.string().trim().optional() })
      .parse(req.query);

    const where: Prisma.ExpenseWhereInput = {};
    if (q.category) where.category = q.category;
    if (q.search) {
      where.OR = [
        { description: { contains: q.search, mode: 'insensitive' } },
        { paidTo: { contains: q.search, mode: 'insensitive' } },
        { category: { contains: q.search, mode: 'insensitive' } },
      ];
    }
    const date = stringDateRangeFilter(q.from, q.to);
    if (date) where.date = date;

    const orderBy = parseSort(q.sort, ['date', 'amount', 'category', 'createdAt'], 'date', 'desc');
    const [data, total] = await Promise.all([
      prisma.expense.findMany({
        where,
        orderBy,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      prisma.expense.count({ where }),
    ]);

    res.json(serialize({ data, total, page: q.page, pageSize: q.pageSize }));
  }),
);

router.post(
  '/',
  requirePerm('expenses'),
  asyncHandler(async (req, res) => {
    const input = expenseSchema.parse(req.body);
    const created = await prisma.$transaction(async (tx) => {
      const rec = await tx.expense.create({
        data: {
          ...input,
          reference: input.reference || null,
          createdBy: req.user!.name,
        },
      });
      await writeAudit(
        tx,
        req.user!,
        'create',
        'Expense',
        `${rec.category}: ${rec.description} — ${money(toNum(rec.amount))}`,
        rec.id,
      );
      return rec;
    });
    res.status(201).json(serialize(created));
  }),
);

router.put(
  '/:id',
  requirePerm('expenses'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const input = expenseSchema.parse(req.body);
    const existing = await prisma.expense.findUnique({ where: { id } });
    if (!existing) throw notFound('Expense not found');

    const updated = await prisma.$transaction(async (tx) => {
      const rec = await tx.expense.update({
        where: { id },
        data: { ...input, reference: input.reference || null },
      });
      await writeAudit(
        tx,
        req.user!,
        'update',
        'Expense',
        `Updated ${rec.description} — ${money(toNum(rec.amount))}`,
        rec.id,
      );
      return rec;
    });
    res.json(serialize(updated));
  }),
);

router.delete(
  '/:id',
  requirePerm('expenses'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const existing = await prisma.expense.findUnique({ where: { id } });
    if (!existing) throw notFound('Expense not found');

    await prisma.$transaction(async (tx) => {
      await tx.expense.delete({ where: { id } });
      await writeAudit(tx, req.user!, 'delete', 'Expense', `Deleted ${existing.description}`, id);
    });
    res.json({ ok: true });
  }),
);

export default router;
