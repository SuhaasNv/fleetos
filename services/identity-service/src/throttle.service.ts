import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { logger, problem } from '@fleetos/nest-kit';
import { RedisService } from './infra';
import { RetryAfterError } from './retry-after';

const WINDOW_SECONDS = 15 * 60;
export const BLOCK_SECONDS = 15 * 60;
export const ACCOUNT_FAILURE_LIMIT = 10;
export const IP_FAILURE_LIMIT = 50;

/**
 * Failed sign-in throttling (FR-IAM-011), all in Redis: failures per (account, IP) and per IP
 * in 15 minutes. If Redis is down we log and let the sign-in through (Redis is never the source
 * of truth, ADR-0009); the gateway's own rate limits still apply.
 */
@Injectable()
export class ThrottleService {
  constructor(private readonly redis: RedisService) {}

  /** Throws 429 SIGN_IN_BLOCKED or RATE_LIMITED when this attempt must not be tried at all. */
  async assertAllowed(email: string, ip: string): Promise<void> {
    try {
      const blockTtl = await this.redis.ttl(this.blockKey(email, ip));
      if (blockTtl > 0) {
        throw new RetryAfterError(
          blockTtl,
          problem(
            'SIGN_IN_BLOCKED',
            429,
            'Too many failed sign-ins',
            'Sign-in is blocked for this account from your network. Try again later or reset your password.',
          ),
        );
      }
      const ipFailures = Number(await this.redis.get(this.ipKey(ip)));
      if (ipFailures >= IP_FAILURE_LIMIT) {
        throw new RetryAfterError(
          Math.max(await this.redis.ttl(this.ipKey(ip)), 1),
          problem(
            'RATE_LIMITED',
            429,
            'Too many failed sign-ins from your network',
          ),
        );
      }
    } catch (error) {
      if (error instanceof RetryAfterError) throw error;
      logger.warn({ err: error }, 'sign-in throttle unavailable');
    }
  }

  /** Records a failed attempt. Returns true exactly once per block, when this failure starts it. */
  async recordFailure(email: string, ip: string): Promise<boolean> {
    try {
      const accountKey = this.failKey(email, ip);
      const accountFailures = await this.hit(accountKey, WINDOW_SECONDS);
      await this.hit(this.ipKey(ip), WINDOW_SECONDS);
      if (accountFailures !== ACCOUNT_FAILURE_LIMIT) return false;
      await this.redis.set(this.blockKey(email, ip), '1', 'EX', BLOCK_SECONDS);
      return true;
    } catch (error) {
      logger.warn({ err: error }, 'sign-in throttle unavailable');
      return false;
    }
  }

  async reset(email: string, ip: string): Promise<void> {
    try {
      await this.redis.del(this.failKey(email, ip));
    } catch (error) {
      logger.warn({ err: error }, 'sign-in throttle unavailable');
    }
  }

  /** Fixed-window counter: returns the new count; the window starts at the first hit. */
  async hit(key: string, windowSeconds: number): Promise<number> {
    const count = await this.redis.incr(key);
    if (count === 1) await this.redis.expire(key, windowSeconds);
    return count;
  }

  async ttl(key: string): Promise<number> {
    return Math.max(await this.redis.ttl(key), 1);
  }

  // Emails are hashed so Redis never holds an address.
  private account(email: string, ip: string): string {
    return `${createHash('sha256').update(email).digest('hex').slice(0, 32)}:${ip}`;
  }
  private failKey = (email: string, ip: string): string =>
    `signin:fail:${this.account(email, ip)}`;
  private blockKey = (email: string, ip: string): string =>
    `signin:block:${this.account(email, ip)}`;
  private ipKey = (ip: string): string => `signin:ip:${ip}`;
}
