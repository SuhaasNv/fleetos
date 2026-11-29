import { Injectable } from '@nestjs/common';
import { getCorrelationId } from '@fleetos/nest-kit';
import { v7 as uuidv7 } from 'uuid';
import type { Prisma } from '../generated/prisma';
import { PrismaService } from './infra';

export type AuditAction =
  | 'user.registered'
  | 'user.email_verified'
  | 'user.password_reset'
  | 'user.password_changed'
  | 'session.refresh_token_reuse_detected'
  | 'user.sign_in_blocked'
  | 'user.google_sign_in'
  | 'user.google_linked'
  | 'user.created_via_google'
  | 'user.session_revoked'
  | 'user.mfa_enrolled'
  | 'user.mfa_verified'
  | 'user.mfa_failed'
  | 'user.recovery_code_used'
  | 'user.admin_created';

/** Insert-only audit trail (NFR-SEC-011). Pass `db` to write inside the caller's transaction. */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  record(
    entry: {
      action: AuditAction;
      userId: string;
      ipPrefix?: string | null;
      changes?: Prisma.InputJsonValue;
    },
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<unknown> {
    return db.auditRecord.create({
      data: {
        id: uuidv7(),
        service: 'identity-service',
        actorId: entry.userId,
        actorType: 'USER',
        action: entry.action,
        resourceType: 'user',
        resourceId: entry.userId,
        ipPrefix: entry.ipPrefix ?? null,
        correlationId: getCorrelationId() ?? null,
        ...(entry.changes && { changes: entry.changes }),
      },
    });
  }
}
