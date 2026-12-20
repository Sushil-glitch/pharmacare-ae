import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { prisma } from './config/prisma.js';
import { errorMiddleware, notFound } from './utils/errors.js';
import authRoutes from './routes/auth.js';
import bootstrapRoutes from './routes/bootstrap.js';
import medicineRoutes from './routes/medicines.js';
import inventoryRoutes from './routes/inventory.js';
import supplierRoutes from './routes/suppliers.js';
import purchaseRoutes from './routes/purchases.js';
import customerRoutes from './routes/customers.js';
import salesRoutes from './routes/sales.js';
import prescriptionRoutes from './routes/prescriptions.js';
import returnRoutes from './routes/returns.js';
import expenseRoutes from './routes/expenses.js';
import staffRoutes from './routes/staff.js';
import settingsRoutes from './routes/settings.js';
import auditRoutes from './routes/audit.js';
import notificationRoutes from './routes/notifications.js';

export function createApp() {
  const app = express();

  if (env.isProd) {
    app.set('trust proxy', 1);
  }

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || env.corsOrigins.includes(origin)) {
          cb(null, true);
        } else {
          cb(new Error('Not allowed by CORS'));
        }
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '8mb' }));
  app.use(cookieParser());
  app.use(pinoHttp({ logger }));

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: env.NODE_ENV === 'test' ? 5000 : 600,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Too many requests. Please slow down and try again.', code: 'RATE_LIMITED' },
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: env.NODE_ENV === 'test' ? 1000 : 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Too many authentication attempts. Please try again later.', code: 'RATE_LIMITED' },
  });

  app.get('/api/health', async (_req, res) => {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ ok: true, env: env.NODE_ENV, timestamp: new Date().toISOString() });
  });

  app.use('/api', apiLimiter);

  app.use('/api/auth', authLimiter, authRoutes);
  app.use('/api/bootstrap', bootstrapRoutes);
  app.use('/api/medicines', medicineRoutes);
  app.use('/api/inventory', inventoryRoutes);
  app.use('/api/suppliers', supplierRoutes);
  app.use('/api/purchases', purchaseRoutes);
  app.use('/api/customers', customerRoutes);
  app.use('/api/sales', salesRoutes);
  app.use('/api/prescriptions', prescriptionRoutes);
  app.use('/api/returns', returnRoutes);
  app.use('/api/expenses', expenseRoutes);
  app.use('/api/staff', staffRoutes);
  app.use('/api/settings', settingsRoutes);
  app.use('/api/audit', auditRoutes);
  app.use('/api/notifications', notificationRoutes);

  app.use('/api', (_req, _res, next) => next(notFound('API endpoint not found')));
  app.use(errorMiddleware);

  return app;
}
