import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/errors.js';

const router = Router();
router.use(requireAuth);

router.post(
  '/read',
  asyncHandler(async (req, res) => {
    const { ids } = z.object({ ids: z.array(z.string().min(1)) }).parse(req.body);
    if (ids.length > 0) {
      await prisma.readNotification.createMany({
        data: ids.map((id) => ({ id })),
        skipDuplicates: true,
      });
    }
    res.json({ ok: true });
  }),
);

export default router;
