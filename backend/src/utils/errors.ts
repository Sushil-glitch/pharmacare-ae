import type { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { ZodError, type ZodIssue } from 'zod';
import { logger } from '../config/logger.js';

export class AppError extends Error {
  status: number;
  code?: string;
  issues?: ZodIssue[];

  constructor(status: number, message: string, code?: string, issues?: ZodIssue[]) {
    super(message);
    this.status = status;
    this.code = code;
    this.issues = issues;
  }
}

export const badRequest = (message: string, code = 'BAD_REQUEST') => new AppError(400, message, code);
export const unauthorized = (message = 'Authentication required') => new AppError(401, message, 'UNAUTHORIZED');
export const forbidden = (message = 'You do not have permission to perform this action') =>
  new AppError(403, message, 'FORBIDDEN');
export const notFound = (message = 'Resource not found') => new AppError(404, message, 'NOT_FOUND');
export const conflict = (message: string) => new AppError(409, message, 'CONFLICT');

export const asyncHandler =
  <T extends Request = Request>(fn: (req: T, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req as T, res, next)).catch(next);
  };

export function errorMiddleware(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    res.status(err.status).json({
      message: err.message,
      ...(err.code ? { code: err.code } : {}),
      ...(err.issues ? { issues: err.issues } : {}),
    });
    return;
  }

  if (err instanceof ZodError) {
    const first = err.issues[0];
    res.status(400).json({
      message: first ? `${first.path.join('.') || 'Input'}: ${first.message}` : 'Validation failed',
      code: 'VALIDATION_ERROR',
      issues: err.issues,
    });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      const target = Array.isArray(err.meta?.target) ? err.meta.target.join(', ') : 'field';
      res.status(409).json({
        message: `A record with this ${target} already exists`,
        code: 'UNIQUE_CONSTRAINT',
      });
      return;
    }
    if (err.code === 'P2025') {
      res.status(404).json({
        message: 'Requested record was not found',
        code: 'NOT_FOUND',
      });
      return;
    }
    if (err.code === 'P2003') {
      res.status(409).json({
        message: 'Cannot modify or delete because it is referenced by other records',
        code: 'FOREIGN_KEY_CONSTRAINT',
      });
      return;
    }
  }

  logger.error({ err }, 'Unhandled error');
  res.status(500).json({
    message: 'An unexpected server error occurred',
    code: 'INTERNAL_ERROR',
  });
}
