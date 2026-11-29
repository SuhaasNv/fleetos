import { Injectable } from '@nestjs/common';
import { logger } from '@fleetos/nest-kit';
import { v7 as uuidv7 } from 'uuid';
import type { Prisma } from '../generated/prisma';
import { PrismaService, RedisService } from './infra';
import {
  type Client,
  audienceOf,
  newOpaqueToken,
  clientOf,
} from './token.service';

const HOUR = 3_600_000;
const IDLE_MS = 7 * 24 * HOUR;
const ABSOLUTE_MS: Record<Client, number> = {
  web: 30 * 24 * HOUR,
  fleet: 30 * 24 * HOUR,
  admin: 8 * HOUR,
};
/** The gateway keeps a revoked fleet or admin session out for as long as its access token could live. */
const REVOKED_SID_TTL_SECONDS = 15 * 60;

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
        idleExpiresAt: new Date(
          Math.min(now.getTime() + IDLE_MS, absolute.getTime()),
        ),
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

  async isRevoked(sid: string): Promise<boolean> {
    return (await this.redis.exists(`revoked:sid:${sid}`)) === 1;
  }
}
