import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { Role } from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { ensureSettings, type Permission } from '../utils/defaults.js';
import { forbidden, unauthorized } from '../utils/errors.js';

export const AUTH_COOKIE = 'pharmacare_token';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function signAuthToken(user: AuthUser): string {
  return jwt.sign(
    { sub: user.id, name: user.name, email: user.email, role: user.role },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'] },
  );
}

export function setAuthCookie(res: Response, token: string) {
  res.cookie(AUTH_COOKIE, token, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: env.isProd ? 'none' : 'lax',
    partitioned: env.isProd,
    path: '/',
    maxAge: 8 * 60 * 60 * 1000,
  } as Parameters<Response['cookie']>[2]);
}

export function clearAuthCookie(res: Response) {
  res.clearCookie(AUTH_COOKIE, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: env.isProd ? 'none' : 'lax',
    partitioned: env.isProd,
    path: '/',
  } as Parameters<Response['clearCookie']>[1]);
}

export async function getEffectivePermissions(role: Role): Promise<Set<string>> {
  const settings = await ensureSettings(prisma);
  if (role === 'admin') {
    return new Set((settings.permissions as Record<string, string[]>).admin ?? []);
  }
  const perms = (settings.permissions as Record<string, string[]>)[role] ?? [];
  return new Set(perms);
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.[AUTH_COOKIE];
    if (!token || typeof token !== 'string') {
      return next(unauthorized('Authentication required'));
    }
    const payload = jwt.verify(token, env.JWT_SECRET) as { sub?: string; purpose?: string };
    if (!payload.sub || payload.purpose === 'password_reset') {
      return next(unauthorized('Invalid session'));
    }
    const staff = await prisma.staff.findUnique({
      where: { id: payload.sub },
      select: { id: true, name: true, email: true, role: true, active: true },
    });
    if (!staff || !staff.active) {
      return next(unauthorized('Account is inactive or no longer exists'));
    }
    req.user = {
      id: staff.id,
      name: staff.name,
      email: staff.email,
      role: staff.role,
    };
    next();
  } catch {
    next(unauthorized('Session expired. Please sign in again.'));
  }
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) {
      return next(forbidden('Your role is not authorized for this action'));
    }
    next();
  };
}

export function requirePerm(perm: Permission) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (!req.user) return next(unauthorized());
      if (req.user.role === 'admin') return next();
      const perms = await getEffectivePermissions(req.user.role);
      if (!perms.has(perm)) {
        return next(forbidden('You do not have permission to perform this action'));
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireAnyPerm(...allowedPerms: Permission[]) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (!req.user) return next(unauthorized());
      if (req.user.role === 'admin') return next();
      const perms = await getEffectivePermissions(req.user.role);
      if (!allowedPerms.some((p) => perms.has(p))) {
        return next(forbidden('You do not have permission to perform this action'));
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}
