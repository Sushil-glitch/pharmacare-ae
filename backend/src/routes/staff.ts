import { Router } from 'express';
import bcrypt from 'bcrypt';
import { Role, type Prisma } from '@prisma/client';
import { z } from 'zod';
import { logger } from '../config/logger.js';
import { prisma } from '../config/prisma.js';
import { requireAuth, requirePerm } from '../middleware/auth.js';
import { writeAudit } from '../utils/audit.js';
import { ALL_PERMISSION_KEYS, ensureSettings } from '../utils/defaults.js';
import { asyncHandler, badRequest, conflict, notFound } from '../utils/errors.js';
import { serialize, today } from '../utils/format.js';
import { sendMail } from '../utils/mailer.js';
import { listQuerySchema, parseSort } from '../utils/query.js';

const router = Router();
router.use(requireAuth);

const staffSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  active: true,
  joinedOn: true,
  lastLogin: true,
};

const createStaffSchema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  email: z.string().trim().email('Enter a valid email'),
  phone: z.string().trim().min(1, 'Phone is required'),
  role: z.nativeEnum(Role),
  active: z.boolean().default(true),
  joinedOn: z.string().trim().optional(),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

const updateStaffSchema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  email: z.string().trim().email('Enter a valid email'),
  phone: z.string().trim().min(1, 'Phone is required'),
  role: z.nativeEnum(Role),
  active: z.boolean().default(true),
  joinedOn: z.string().trim().optional(),
  password: z.string().min(8, 'Password must be at least 8 characters').optional().or(z.literal('')),
});

router.get(
  '/',
  requirePerm('staff'),
  asyncHandler(async (req, res) => {
    const q = listQuerySchema
      .extend({ role: z.nativeEnum(Role).optional() })
      .parse(req.query);

    const where: Prisma.StaffWhereInput = {};
    if (q.role) where.role = q.role;
    if (q.search) {
      where.OR = [
        { name: { contains: q.search, mode: 'insensitive' } },
        { email: { contains: q.search, mode: 'insensitive' } },
        { phone: { contains: q.search, mode: 'insensitive' } },
      ];
    }

    const orderBy = parseSort(q.sort, ['name', 'role', 'joinedOn', 'createdAt'], 'joinedOn', 'asc');
    const [data, total] = await Promise.all([
      prisma.staff.findMany({
        where,
        select: staffSelect,
        orderBy,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      prisma.staff.count({ where }),
    ]);

    res.json(serialize({ data, total, page: q.page, pageSize: q.pageSize }));
  }),
);

router.post(
  '/',
  requirePerm('staff'),
  asyncHandler(async (req, res) => {
    const input = createStaffSchema.parse(req.body);
    const dupe = await prisma.staff.findFirst({
      where: { email: { equals: input.email, mode: 'insensitive' } },
    });
    if (dupe) throw conflict('Email already in use');

    const passwordHash = await bcrypt.hash(input.password, 12);
    const created = await prisma.$transaction(async (tx) => {
      const rec = await tx.staff.create({
        data: {
          name: input.name,
          email: input.email.toLowerCase(),
          phone: input.phone,
          role: input.role,
          active: input.active,
          joinedOn: input.joinedOn || today(),
          passwordHash,
        },
        select: staffSelect,
      });
      await writeAudit(tx, req.user!, 'create', 'Staff', `Added ${rec.name} as ${rec.role}`, rec.id);
      return rec;
    });

    sendMail({
      to: created.email,
      subject: 'Welcome to PharmaCare',
      text: `Hi ${created.name},\n\nYour PharmaCare staff account (${created.role}) has been created.\nYou can sign in using your email: ${created.email}.\n`,
    }).catch((err) => logger.warn({ err, email: created.email }, 'Failed to send staff welcome email'));

    res.status(201).json(serialize(created));
  }),
);

router.put(
  '/:id',
  requirePerm('staff'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const input = updateStaffSchema.parse(req.body);
    const existing = await prisma.staff.findUnique({ where: { id } });
    if (!existing) throw notFound('Staff member not found');

    const dupe = await prisma.staff.findFirst({
      where: { id: { not: id }, email: { equals: input.email, mode: 'insensitive' } },
    });
    if (dupe) throw conflict('Email already in use');

    if (id === req.user!.id && !input.active) {
      throw badRequest('You cannot deactivate your own account');
    }

    const activeAdmins = await prisma.staff.count({
      where: { id: { not: id }, role: 'admin', active: true },
    });
    if (activeAdmins === 0 && !(input.role === 'admin' && input.active)) {
      throw badRequest('At least one active admin is required');
    }

    const passwordHash = input.password ? await bcrypt.hash(input.password, 12) : undefined;
    const updated = await prisma.$transaction(async (tx) => {
      const rec = await tx.staff.update({
        where: { id },
        data: {
          name: input.name,
          email: input.email.toLowerCase(),
          phone: input.phone,
          role: input.role,
          active: input.active,
          ...(input.joinedOn ? { joinedOn: input.joinedOn } : {}),
          ...(passwordHash ? { passwordHash } : {}),
        },
        select: staffSelect,
      });
      await writeAudit(
        tx,
        req.user!,
        'update',
        'Staff',
        `Updated ${rec.name} (${rec.role}, ${rec.active ? 'active' : 'inactive'})`,
        rec.id,
      );
      return rec;
    });
    res.json(serialize(updated));
  }),
);

router.delete(
  '/:id',
  requirePerm('staff'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    if (id === req.user!.id) throw badRequest('You cannot delete your own account');
    const st = await prisma.staff.findUnique({ where: { id } });
    if (!st) throw notFound('Staff not found');
    if (st.role === 'admin' && st.active) {
      const otherAdmins = await prisma.staff.count({
        where: { id: { not: id }, role: 'admin', active: true },
      });
      if (otherAdmins === 0) throw badRequest('At least one active admin is required');
    }

    await prisma.$transaction(async (tx) => {
      await tx.staff.delete({ where: { id } });
      await writeAudit(tx, req.user!, 'delete', 'Staff', `Removed ${st.name}`, id);
    });
    res.json({ ok: true });
  }),
);

router.put(
  '/permissions/:role',
  requirePerm('staff'),
  asyncHandler(async (req, res) => {
    const role = z.nativeEnum(Role).parse(req.params.role);
    if (role === 'admin') throw badRequest('Admin permissions cannot be changed');
    const { permissions } = z
      .object({ permissions: z.array(z.enum(ALL_PERMISSION_KEYS)) })
      .parse(req.body);

    await prisma.$transaction(async (tx) => {
      const current = await ensureSettings(tx);
      const nextPerms = { ...(current.permissions as Record<string, string[]>), [role]: permissions };
      await tx.settings.update({ where: { id: 1 }, data: { permissions: nextPerms } });
      await writeAudit(
        tx,
        req.user!,
        'settings',
        'Permissions',
        `Updated ${role} permissions (${permissions.length} granted)`,
      );
    });
    res.json({ ok: true, role, permissions });
  }),
);

export default router;
