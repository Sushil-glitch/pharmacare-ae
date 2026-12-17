import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { requireAuth, requirePerm } from '../middleware/auth.js';
import { writeAudit } from '../utils/audit.js';
import { ensureSettings } from '../utils/defaults.js';
import { asyncHandler } from '../utils/errors.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const s = await ensureSettings(prisma);
    res.json({
      pharmacy: s.pharmacy,
      tax: s.tax,
      invoice: s.invoice,
      inventory: s.inventory,
      notifications: s.notifications,
      expenseCategories: s.expenseCategories,
      permissions: s.permissions,
    });
  }),
);

const patchSchema = z.object({
  section: z.string().trim().default('Settings'),
  patch: z.object({
    pharmacy: z.record(z.unknown()).optional(),
    tax: z.record(z.unknown()).optional(),
    invoice: z.record(z.unknown()).optional(),
    inventory: z.record(z.unknown()).optional(),
    notifications: z.record(z.unknown()).optional(),
    expenseCategories: z.array(z.string()).optional(),
  }),
});

router.put(
  '/',
  requirePerm('settings'),
  asyncHandler(async (req, res) => {
    const { section, patch } = patchSchema.parse(req.body);
    const updated = await prisma.$transaction(async (tx) => {
      await ensureSettings(tx);
      const data: Prisma.SettingsUpdateInput = {};
      if (patch.pharmacy) data.pharmacy = patch.pharmacy as Prisma.InputJsonValue;
      if (patch.tax) data.tax = patch.tax as Prisma.InputJsonValue;
      if (patch.invoice) data.invoice = patch.invoice as Prisma.InputJsonValue;
      if (patch.inventory) data.inventory = patch.inventory as Prisma.InputJsonValue;
      if (patch.notifications) data.notifications = patch.notifications as Prisma.InputJsonValue;
      if (patch.expenseCategories) data.expenseCategories = patch.expenseCategories as Prisma.InputJsonValue;

      const s = await tx.settings.update({ where: { id: 1 }, data });
      await writeAudit(tx, req.user!, 'settings', 'Settings', `Updated ${section}`);
      return s;
    });

    res.json({
      pharmacy: updated.pharmacy,
      tax: updated.tax,
      invoice: updated.invoice,
      inventory: updated.inventory,
      notifications: updated.notifications,
      expenseCategories: updated.expenseCategories,
      permissions: updated.permissions,
    });
  }),
);

export default router;
