import { Router } from 'express';
import { AuditAction, type Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { requireAuth, requirePerm } from '../middleware/auth.js';
import { asyncHandler } from '../utils/errors.js';
import { serialize } from '../utils/format.js';
import { dateRangeFilter, listQuerySchema, parseSort } from '../utils/query.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  requirePerm('audit'),
  asyncHandler(async (req, res) => {
    const q = listQuerySchema
      .extend({
        action: z.nativeEnum(AuditAction).optional(),
        entity: z.string().trim().optional(),
      })
      .parse(req.query);

    const where: Prisma.AuditLogWhereInput = {};
    if (q.action) where.action = q.action;
    if (q.entity) where.entity = q.entity;
    if (q.search) {
      where.OR = [
        { user: { contains: q.search, mode: 'insensitive' } },
        { entity: { contains: q.search, mode: 'insensitive' } },
        { details: { contains: q.search, mode: 'insensitive' } },
      ];
    }
    const at = dateRangeFilter(q.from, q.to);
    if (at) where.at = at;

    const orderBy = parseSort(q.sort, ['at', 'action', 'entity'], 'at', 'desc');
    const [data, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      prisma.auditLog.count({ where }),
    ]);

    res.json(serialize({ data, total, page: q.page, pageSize: q.pageSize }));
  }),
);

export default router;
