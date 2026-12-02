import { Injectable } from '@nestjs/common';
import type { AuthClaims } from '@fleetos/auth';
import { getCorrelationId } from '@fleetos/nest-kit';
import { v7 as uuidv7 } from 'uuid';
import type { Prisma } from '../generated/prisma';
import { PrismaService } from './infra';

/** Insert-only audit trail (NFR-SEC-011). Pass `db` to write inside the caller's transaction. */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /** `actor` is the caller's token claims, or undefined for the system itself (operator activation). */
  record(
    entry: {
      action: string;
      actor: Pick<AuthClaims, 'userId' | 'groups'> | undefined;
      resourceType:
        'operator' | 'location' | 'vehicle' | 'category' | 'maintenance';
      resourceId: string;
      changes?: Prisma.InputJsonValue;
    },
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<unknown> {
    return db.auditRecord.create({
      data: {
        id: uuidv7(),
        service: 'fleet-service',
        actorId: entry.actor?.userId ?? null,
        actorType: entry.actor ? 'USER' : 'SYSTEM',
        adminGroup: entry.actor?.groups[0] ?? null,
        action: entry.action,
        resourceType: entry.resourceType,
        resourceId: entry.resourceId,
        correlationId: getCorrelationId() ?? null,
        ...(entry.changes && { changes: entry.changes }),
      },
    });
  }
}
