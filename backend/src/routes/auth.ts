import { Router } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { prisma } from '../config/prisma.js';
import { writeAudit } from '../utils/audit.js';
import { ensureCounter, ensureSettings } from '../utils/defaults.js';
import { asyncHandler, badRequest, conflict, forbidden, unauthorized } from '../utils/errors.js';
import { today } from '../utils/format.js';
import { sendMail } from '../utils/mailer.js';
import { clearAuthCookie, requireAuth, setAuthCookie, signAuthToken } from '../middleware/auth.js';

const router = Router();

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email'),
  password: z.string().min(1, 'Password is required'),
});

const setupSchema = z.object({
  name: z.string().trim().min(2, 'Name is required'),
  email: z.string().trim().email('Enter a valid email'),
  phone: z.string().trim().min(6, 'Phone is required'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  pharmacyName: z.string().trim().optional(),
});

router.get(
  '/setup-status',
  asyncHandler(async (_req, res) => {
    const count = await prisma.staff.count();
    res.json({ needsSetup: count === 0 });
  }),
);

router.post(
  '/setup',
  asyncHandler(async (req, res) => {
    const input = setupSchema.parse(req.body);
    const existingCount = await prisma.staff.count();
    if (existingCount > 0) {
      throw conflict('Initial setup has already been completed');
    }

    const passwordHash = await bcrypt.hash(input.password, 12);
    const user = await prisma.$transaction(async (tx) => {
      const settings = await ensureSettings(tx);
      if (input.pharmacyName) {
        const pharmacy = { ...(settings.pharmacy as Record<string, unknown>), name: input.pharmacyName };
        await tx.settings.update({ where: { id: 1 }, data: { pharmacy } });
      }
      await ensureCounter(tx);

      const created = await tx.staff.create({
        data: {
          name: input.name,
          email: input.email.toLowerCase(),
          phone: input.phone,
          role: 'admin',
          passwordHash,
          active: true,
          joinedOn: today(),
          lastLogin: new Date(),
        },
        select: { id: true, name: true, email: true, role: true },
      });

      await writeAudit(tx, created, 'create', 'Staff', `Initial admin account created (${created.email})`, created.id);
      return created;
    });

    const token = signAuthToken(user);
    setAuthCookie(res, token);
    res.status(201).json(user);
  }),
);

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    const staff = await prisma.staff.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
    });
    if (!staff) {
      throw unauthorized('Invalid email or password');
    }
    const valid = await bcrypt.compare(password, staff.passwordHash);
    if (!valid) {
      throw unauthorized('Invalid email or password');
    }
    if (!staff.active) {
      throw forbidden('This account is deactivated. Contact your administrator.');
    }

    await prisma.staff.update({
      where: { id: staff.id },
      data: { lastLogin: new Date() },
    });

    const user = {
      id: staff.id,
      name: staff.name,
      email: staff.email,
      role: staff.role,
    };

    await writeAudit(prisma, user, 'login', 'Session', 'Signed in');

    const token = signAuthToken(user);
    setAuthCookie(res, token);
    res.json(user);
  }),
);

router.post(
  '/logout',
  asyncHandler(async (req, res) => {
    if (req.cookies?.pharmacare_token) {
      try {
        await new Promise<void>((resolve) => {
          requireAuth(req, res, () => resolve());
        });
        if (req.user) {
          await writeAudit(prisma, req.user, 'logout', 'Session', 'Signed out');
        }
      } catch {
        // ignore invalid token during logout
      }
    }
    clearAuthCookie(res);
    res.json({ ok: true });
  }),
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json(req.user);
  }),
);

router.post(
  '/forgot-password',
  asyncHandler(async (req, res) => {
    const { email } = z.object({ email: z.string().trim().email('Enter a valid email') }).parse(req.body);
    const staff = await prisma.staff.findFirst({
      where: { email: { equals: email, mode: 'insensitive' }, active: true },
    });

    if (staff) {
      const resetToken = jwt.sign({ sub: staff.id, purpose: 'password_reset' }, env.JWT_SECRET, { expiresIn: '15m' });
      const origin = env.corsOrigins[0] || 'http://localhost:5173';
      const resetUrl = `${origin}/login?resetToken=${encodeURIComponent(resetToken)}`;
      sendMail({
        to: staff.email,
        subject: 'PharmaCare — Password Reset Request',
        text: `Hi ${staff.name},\n\nA password reset was requested for your PharmaCare account.\n\nUse this link within 15 minutes to reset your password:\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`,
        html: `<p>Hi ${staff.name},</p><p>A password reset was requested for your PharmaCare account.</p><p><a href="${resetUrl}">Reset your password</a> (valid for 15 minutes).</p><p>If you did not request this, you can safely ignore this email.</p>`,
      }).catch((err) => logger.warn({ err, email: staff.email }, 'Failed to send password reset email'));
    }

    res.json({ ok: true });
  }),
);

router.post(
  '/reset-password',
  asyncHandler(async (req, res) => {
    const { token, password } = z
      .object({
        token: z.string().min(1, 'Reset token is required'),
        password: z.string().min(8, 'Password must be at least 8 characters'),
      })
      .parse(req.body);

    let payload: { sub?: string; purpose?: string };
    try {
      payload = jwt.verify(token, env.JWT_SECRET) as { sub?: string; purpose?: string };
    } catch {
      throw badRequest('Reset link is invalid or has expired');
    }

    if (!payload.sub || payload.purpose !== 'password_reset') {
      throw badRequest('Invalid reset token');
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const staff = await prisma.staff.update({
      where: { id: payload.sub },
      data: { passwordHash },
      select: { id: true, name: true, role: true },
    });

    await writeAudit(prisma, staff, 'update', 'Staff', 'Password reset completed', staff.id);
    res.json({ ok: true });
  }),
);

export default router;
