import type { AuditAction, Prisma, PrismaClient } from '@prisma/client';

type DbClient = PrismaClient | Prisma.TransactionClient;

export interface AuditActor {
  id: string;
  name: string;
  role: string;
}

export async function writeAudit(
  db: DbClient,
  actor: AuditActor,
  action: AuditAction,
  entity: string,
  details: string,
  entityId?: string,
) {
  return db.auditLog.create({
    data: {
      user: actor.name,
      role: actor.role,
      action,
      entity,
      entityId,
      details,
    },
  });
}
