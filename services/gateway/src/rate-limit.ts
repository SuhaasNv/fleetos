import { Inject, Injectable } from '@nestjs/common';
import { logger } from '@fleetos/nest-kit';
import type Redis from 'ioredis';
import { CONFIG, type Config, REDIS } from './config';

const MINUTE = 60_000;
const HOUR = 3_600_000;

interface Rule {
  name: string;
  limit: number;
  windowMs: number;
}

@Injectable()
export class RateLimiter {
  private readonly byPath: Record<string, Rule>;
  private readonly fallback: Rule;

  constructor(
    @Inject(CONFIG) cfg: Config,
    @Inject(REDIS) private readonly redis: Redis,
  ) {
    this.byPath = {
      '/v1/auth/login': {
        name: 'login',
        limit: cfg.RATE_LIMIT_LOGIN_PER_MINUTE,
        windowMs: MINUTE,
      },
      '/v1/auth/register': {
        name: 'register',
        limit: cfg.RATE_LIMIT_REGISTER_PER_HOUR,
        windowMs: HOUR,
      },
      '/v1/auth/password/forgot': {
        name: 'forgot',
        limit: cfg.RATE_LIMIT_FORGOT_PER_HOUR,
        windowMs: HOUR,
      },
    };
    this.fallback = {
      name: 'default',
      limit: cfg.RATE_LIMIT_DEFAULT_PER_MINUTE,
      windowMs: MINUTE,
    };
  }

  /** Fixed window per IP. Returns seconds to wait when over the limit; fails open if Redis is down. */
  async check(path: string, ip: string): Promise<number | undefined> {
    const rule = this.byPath[path] ?? this.fallback;
    const key = `rl:${rule.name}:${ip}`;
    try {
      const results = await this.redis.multi().incr(key).pttl(key).exec();
      const count = Number(results?.[0]?.[1]);
      let ttl = Number(results?.[1]?.[1]);
      if (!(ttl > 0)) {
        await this.redis.pexpire(key, rule.windowMs);
        ttl = rule.windowMs;
      }
      return count > rule.limit ? Math.ceil(ttl / 1000) : undefined;
    } catch (error) {
      logger.warn({ err: error }, 'rate limiting unavailable, failing open');
      return undefined;
    }
  }
}
