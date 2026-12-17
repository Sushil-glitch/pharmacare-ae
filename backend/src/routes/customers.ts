import { Router } from 'express';
import { PaymentMode, type Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { requireAnyPerm, requireAuth, requirePerm } from '../middleware/auth.js';
import { writeAudit } from '../utils/audit.js';
import { asyncHandler, badRequest, conflict, notFound } from '../utils/errors.js';
import { money, round2, serialize, toNum } from '../utils/format.js';
import { dateRangeFilter, listQuerySchema, parseSort } from '../utils/query.js';

const router = Router();
router.use(requireAuth);

const customerSchema = z.object({
  name: z.string().trim().min(1, 'Customer name is required'),
  phone: z.string().trim().min(1, 'Phone number is required'),
  email: z.string().trim().email('Valid email required').optional().or(z.literal('')),
  address: z.string().trim().optional().or(z.literal('')),
  creditLimit: z.coerce.number().min(0).default(0),
});

router.get(
  '/',
  requireAnyPerm('customers', 'pos'),
  asyncHandler(async (req, res) => {
    const q = listQuerySchema.parse(req.query);
    const where: Prisma.CustomerWhereInput = {};
    if (q.search) {
      where.OR = [
        { name: { contains: q.search, mode: 'insensitive' } },
        { phone: { contains: q.search, mode: 'insensitive' } },
        { email: { contains: q.search, mode: 'insensitive' } },
      ];
    }
    const createdAt = dateRangeFilter(q.from, q.to);
    if (createdAt) where.createdAt = createdAt;

    const orderBy = parseSort(q.sort, ['name', 'creditBalance', 'createdAt'], 'createdAt', 'desc');
    const [data, total] = await Promise.all([
      prisma.customer.findMany({
        where,
        orderBy,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      prisma.customer.count({ where }),
    ]);

    res.json(serialize({ data, total, page: q.page, pageSize: q.pageSize }));
  }),
);

router.post(
  '/',
  requirePerm('customers'),
  asyncHandler(async (req, res) => {
    const input = customerSchema.parse(req.body);
    const dupe = await prisma.customer.findUnique({ where: { phone: input.phone } });
    if (dupe) throw conflict('A customer with this phone number exists');

    const created = await prisma.$transaction(async (tx) => {
      const rec = await tx.customer.create({
        data: {
          name: input.name,
          phone: input.phone,
          email: input.email || null,
          address: input.address || null,
          creditLimit: input.creditLimit,
          creditBalance: 0,
        },
      });
      await writeAudit(tx, req.user!, 'create', 'Customer', `Added ${rec.name}`, rec.id);
      return rec;
    });
    res.status(201).json(serialize(created));
  }),
);

router.put(
  '/:id',
  requirePerm('customers'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const input = customerSchema.parse(req.body);
    const existing = await prisma.customer.findUnique({ where: { id } });
    if (!existing) throw notFound('Customer not found');

    const dupe = await prisma.customer.findFirst({ where: { id: { not: id }, phone: input.phone } });
    if (dupe) throw conflict('A customer with this phone number exists');

    const updated = await prisma.$transaction(async (tx) => {
      const rec = await tx.customer.update({
        where: { id },
        data: {
          name: input.name,
          phone: input.phone,
          email: input.email || null,
          address: input.address || null,
          creditLimit: input.creditLimit,
        },
      });
      await writeAudit(tx, req.user!, 'update', 'Customer', `Updated ${rec.name}`, rec.id);
      return rec;
    });
    res.json(serialize(updated));
  }),
);

router.delete(
  '/:id',
  requirePerm('customers'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const c = await prisma.customer.findUnique({ where: { id } });
    if (!c) throw notFound('Customer not found');
    if (toNum(c.creditBalance) > 0) throw conflict('Customer has an outstanding credit balance');
    const saleCount = await prisma.sale.count({ where: { customerId: id } });
    if (saleCount > 0) throw conflict('Customer has purchase history and cannot be deleted');

    await prisma.$transaction(async (tx) => {
      await tx.customer.delete({ where: { id } });
      await writeAudit(tx, req.user!, 'delete', 'Customer', `Deleted ${c.name}`, id);
    });
    res.json({ ok: true });
  }),
);

const customerPaySchema = z.object({
  amount: z.coerce.number().positive('Amount must be greater than zero'),
  mode: z.enum(['cash', 'upi', 'card']),
});

router.post(
  '/:id/payments',
  requirePerm('customers'),
  asyncHandler(async (req, res) => {
    const customerId = String(req.params.id);
    const input = customerPaySchema.parse(req.body);

    const payment = await prisma.$transaction(async (tx) => {
      const c = await tx.customer.findUnique({ where: { id: customerId } });
      if (!c) throw notFound('Customer not found');
      const balance = toNum(c.creditBalance);
      if (input.amount > balance + 0.005) {
        throw badRequest(`Amount exceeds balance ${money(balance)}`);
      }
      const nextBalance = round2(balance - input.amount);
      await tx.customer.update({
        where: { id: customerId },
        data: { creditBalance: nextBalance },
      });
      const rec = await tx.customerPayment.create({
        data: {
          customerId,
          amount: input.amount,
          mode: input.mode as PaymentMode,
        },
      });
      await writeAudit(
        tx,
        req.user!,
        'payment',
        'Customer',
        `Received ${money(input.amount)} from ${c.name}`,
        customerId,
      );
      return rec;
    });
    res.status(201).json(serialize(payment));
  }),
);

export default router;
