import { Injectable } from '@nestjs/common';
import { logger, problem } from '@fleetos/nest-kit';
import { v7 as uuidv7 } from 'uuid';
import type { Prisma } from '../generated/prisma';
import { AuditService } from './audit.service';
import { PrismaService, RedisService } from './infra';
import {
  type Client,
  audienceOf,
  newOpaqueToken,
  clientOf,
} from './token.service';

const HOUR = 3_600_000;
/** Idle limits: 15 minutes for admins (FR-IAM-019), 7 days otherwise. */
const IDLE_MS: Record<Client, number> = {
  web: 7 * 24 * HOUR,
  fleet: 7 * 24 * HOUR,
  admin: 15 * 60_000,
};
const ABSOLUTE_MS: Record<Client, number> = {
  web: 30 * 24 * HOUR,
  fleet: 30 * 24 * HOUR,
  admin: 8 * HOUR,
};
/** The gateway keeps a revoked fleet or admin session out for as long as its access token could live. */
const REVOKED_SID_TTL_SECONDS = 15 * 60;

/** When a session that is used at `now` goes idle. */
export const idleExpiry = (
  client: Client,
  now: Date,
  absoluteExpiresAt: Date,
): Date =>
  new Date(
    Math.min(now.getTime() + IDLE_MS[client], absoluteExpiresAt.getTime()),
  );

export const cookieMaxAgeSeconds = (client: Client): number =>
  ABSOLUTE_MS[client] / 1000;

export interface RequestMeta {
  ip: string;
  userAgent: string | null;
}

/** A /24 (IPv4) or /48 (IPv6) prefix: enough to show "approximate location" without storing the address. */
export function ipPrefix(ip: string): string {
  if (ip.includes(':')) return `${ip.split(':').slice(0, 3).join(':')}::/48`;
  return `${ip.split('.').slice(0, 3).join('.')}.0/24`;
}

@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly audit: AuditService,
  ) {}

  /** Opens a session and its first refresh token. */
  async start(
    userId: string,
    client: Client,
    meta: RequestMeta,
  ): Promise<{ sessionId: string; refreshToken: string }> {
    const now = new Date();
    const absolute = new Date(now.getTime() + ABSOLUTE_MS[client]);
    const refresh = newOpaqueToken();
    const sessionId = uuidv7();
    await this.prisma.session.create({
      data: {
        id: sessionId,
        userId,
        familyId: uuidv7(),
        audience: audienceOf(client),
        lastUsedAt: now,
        idleExpiresAt: idleExpiry(client, now, absolute),
        absoluteExpiresAt: absolute,
        userAgent: meta.userAgent?.slice(0, 300) ?? null,
        ipPrefix: ipPrefix(meta.ip),
        refreshTokens: {
          create: { id: uuidv7(), tokenHash: refresh.hash },
        },
      },
    });
    return { sessionId, refreshToken: refresh.token };
  }

  /**
   * Revokes every live session matching `where`. Fleet and admin sessions also go on the Redis
   * revocation list the gateway checks, so access ends within seconds instead of 15 minutes.
   */
  async revoke(
    where: Prisma.SessionWhereInput,
    reason: string,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<void> {
    const live = await db.session.findMany({
      where: { ...where, revokedAt: null },
      select: { id: true, audience: true },
    });
    if (live.length === 0) return;
    await db.session.updateMany({
      where: { id: { in: live.map((s) => s.id) } },
      data: { revokedAt: new Date(), revokeReason: reason },
    });
    const privileged = live.filter((s) => clientOf(s.audience) !== 'web');
    try {
      await Promise.all(
        privileged.map((s) =>
          this.redis.set(
            `revoked:sid:${s.id}`,
            '1',
            'EX',
            REVOKED_SID_TTL_SECONDS,
          ),
        ),
      );
    } catch (error) {
      logger.error({ err: error }, 'could not publish session revocation');
    }
  }

  /** The user's sessions that can still be used, newest first (FR-IAM-006). */
  async listActive(userId: string, currentSid: string) {
    const now = new Date();
    const rows = await this.prisma.session.findMany({
      where: {
        userId,
        revokedAt: null,
        idleExpiresAt: { gt: now },
        absoluteExpiresAt: { gt: now },
      },
      orderBy: { createdAt: 'desc' },
    });
    return {
      items: rows.map((s) => ({
        id: s.id,
        current: s.id === currentSid,
        client: clientOf(s.audience),
        userAgent: s.userAgent,
        ipPrefix: s.ipPrefix,
        createdAt: s.createdAt.toISOString(),
        lastUsedAt: s.lastUsedAt.toISOString(),
      })),
    };
  }

  /** Ends one of the user's own sessions; any other id, including someone else's, is a 404. Returns its client. */
  async revokeOwn(userId: string, sessionId: string): Promise<Client> {
    const session = await this.prisma.session.findFirst({
      where: { id: sessionId, userId, revokedAt: null },
    });
    if (!session) throw problem('NOT_FOUND', 404, 'Session not found');
    await this.revoke({ id: session.id }, 'USER_REVOKED');
    await this.audit.record({
      action: 'user.session_revoked',
      userId,
      changes: { sessionId },
    });
    return clientOf(session.audience);
  }

  /** Ends every session of the user except the current one. */
  async revokeOthers(
    userId: string,
    currentSid: string,
    scope: 'others',
  ): Promise<void> {
    await this.revoke(
      { userId, id: { not: currentSid } },
      'USER_REVOKED_OTHERS',
    );
    await this.audit.record({
      action: 'user.session_revoked',
      userId,
      changes: { scope },
    });
  }

  async isRevoked(sid: string): Promise<boolean> {
    return (await this.redis.exists(`revoked:sid:${sid}`)) === 1;
  }
}
