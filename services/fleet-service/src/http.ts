import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  type PipeTransform,
} from '@nestjs/common';
import {
  type AuthClaims,
  assertLocationAccess,
  assertOperatorAccess,
} from '@fleetos/auth';
import { problem } from '@fleetos/nest-kit';
import type { Response } from 'express';
import { validate } from 'uuid';
import { Prisma } from '../generated/prisma';
import { AuditService } from './audit.service';
import { PrismaService } from './infra';

/** Path IDs: anything that is not a UUID cannot exist, so it is a 404 rather than a database error. */
export class ParseIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!validate(value)) throw problem('NOT_FOUND', 404, 'Not found');
    return value;
  }
}

/** The caller's operator. Operator tokens always carry `opr`; without it nothing is theirs. */
export function operatorIdOf(claims: AuthClaims): string {
  if (!claims.operatorId) throw problem('NOT_FOUND', 404, 'Not found');
  return claims.operatorId;
}

/** Locations a staff member is limited to; undefined for operator admins (no limit). */
export function staffLocations(claims: AuthClaims): string[] | undefined {
  const staffOnly =
    claims.roles.includes('OPERATOR_STAFF') &&
    !claims.roles.includes('OPERATOR_ADMIN');
  return staffOnly ? (claims.locationIds ?? []) : undefined;
}

/** True for a Prisma error with this code (P2002 unique violation, P2025 no row matched). */
export const hasPrismaCode = (error: unknown, code: string): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;

/** An update guarded by `where: { id, version }` that matched nothing means someone else changed the record. */
export const staleVersion = () =>
  problem(
    'PRECONDITION_FAILED',
    412,
    'This record changed elsewhere',
    'Reload and try again.',
  );

export const etag = (res: Response, version: number): void => {
  res.setHeader('ETag', `"v${version}"`);
};

/** Optional optimistic locking: a given If-Match must match the current version (412 otherwise). */
export function checkIfMatch(
  ifMatch: string | undefined,
  version: number,
): void {
  if (ifMatch !== undefined && ifMatch !== `"v${version}"`) {
    throw staleVersion();
  }
}

// ---------------------------------------------------------------- cursor paging

/** Cursors are the last ID of the previous page (UUID v7 sorts by creation time), base64url encoded. */
export function decodeCursor(cursor: string | undefined): string | undefined {
  if (cursor === undefined) return undefined;
  const id = Buffer.from(cursor, 'base64url').toString();
  if (!validate(id)) {
    throw problem('VALIDATION_FAILED', 422, 'Validation failed', undefined, [
      { field: 'cursor', code: 'INVALID', message: 'Invalid cursor' },
    ]);
  }
  return id;
}

/** Pass rows fetched with `take: limit + 1`, newest first. */
export function toPage<T extends { id: string }>(
  rows: T[],
  limit: number,
): { items: T[]; nextCursor: string | null } {
  const items = rows.slice(0, limit);
  const last = items[items.length - 1];
  return {
    items,
    nextCursor:
      rows.length > limit && last
        ? Buffer.from(last.id).toString('base64url')
        : null,
  };
}

// ---------------------------------------------------------------- scoped loading

/** Loads records the caller may touch. Missing, another operator's, or outside a staff member's locations: all 404. */
@Injectable()
export class ScopeService {
  constructor(private readonly prisma: PrismaService) {}

  async location(claims: AuthClaims, id: string) {
    const row = await this.prisma.location.findUnique({ where: { id } });
    if (!row) throw problem('NOT_FOUND', 404, 'Not found');
    assertOperatorAccess(claims, row.operatorId);
    assertLocationAccess(claims, row.id);
    return row;
  }

  async vehicle(claims: AuthClaims, id: string) {
    const row = await this.prisma.vehicle.findUnique({ where: { id } });
    if (!row) throw problem('NOT_FOUND', 404, 'Not found');
    assertOperatorAccess(claims, row.operatorId);
    assertLocationAccess(claims, row.locationId);
    return row;
  }
}

// ---------------------------------------------------------------- operator activation

/**
 * An operator is INVITED until one of its operator admins first calls the fleet API (FR-ADM-004).
 * Runs after the token check; a cheap no-op once the operator is active.
 */
@Injectable()
export class ActivationGuard implements CanActivate {
  private readonly active = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const claims = context
      .switchToHttp()
      .getRequest<{ auth?: AuthClaims }>().auth;
    const operatorId = claims?.operatorId;
    if (
      !claims ||
      !operatorId ||
      !claims.roles.includes('OPERATOR_ADMIN') ||
      this.active.has(operatorId)
    ) {
      return true;
    }
    const { count } = await this.prisma.operator.updateMany({
      where: { id: operatorId, status: 'INVITED' },
      data: { status: 'ACTIVE', version: { increment: 1 } },
    });
    if (count > 0) {
      await this.audit.record({
        action: 'operator.activated',
        actor: claims,
        resourceType: 'operator',
        resourceId: operatorId,
        changes: { status: 'ACTIVE' },
      });
    }
    this.active.add(operatorId);
    return true;
  }
}
