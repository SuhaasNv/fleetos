import { Redis } from 'ioredis';
import { RedisService } from './infra';
import type { Config } from './config';
import {
  ACCOUNT_FAILURE_LIMIT,
  IP_FAILURE_LIMIT,
  ThrottleService,
} from './throttle.service';

describe('sign-in throttle (FR-IAM-011), against Redis', () => {
  let redis: RedisService;
  let raw: Redis;
  let throttle: ThrottleService;

  beforeAll(() => {
    const config = {
      REDIS_URL: process.env.REDIS_URL,
      REDIS_KEY_PREFIX: 'idtest:unit:',
    } as Config;
    redis = new RedisService(config);
    raw = new Redis(config.REDIS_URL);
    throttle = new ThrottleService(redis);
  });
  beforeEach(async () => {
    const keys = await raw.keys('idtest:unit:*');
    if (keys.length) await raw.del(...keys);
  });
  afterAll(async () => {
    await redis.quit();
    await raw.quit();
  });

  const fail = async (n: number, email = 'a@example.com', ip = '1.1.1.1') => {
    const results: boolean[] = [];
    for (let i = 0; i < n; i++)
      results.push(await throttle.recordFailure(email, ip));
    return results;
  };

  it('does not block at 9 failures and blocks at the 10th, once', async () => {
    expect(await fail(ACCOUNT_FAILURE_LIMIT - 1)).not.toContain(true);
    await expect(
      throttle.assertAllowed('a@example.com', '1.1.1.1'),
    ).resolves.toBeUndefined();
    expect(await fail(1)).toEqual([true]);
    // Further failures during the block do not start another one (one email per block).
    expect(await fail(1)).toEqual([false]);
  });

  it('answers 429 SIGN_IN_BLOCKED with a Retry-After of up to 15 minutes', async () => {
    await fail(ACCOUNT_FAILURE_LIMIT);
    const error = await throttle
      .assertAllowed('a@example.com', '1.1.1.1')
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 429, code: 'SIGN_IN_BLOCKED' });
    const retry = (error as { retryAfterSeconds: number }).retryAfterSeconds;
    expect(retry).toBeGreaterThan(890);
    expect(retry).toBeLessThanOrEqual(900);
  });

  it('blocks only that account from that IP', async () => {
    await fail(ACCOUNT_FAILURE_LIMIT);
    await expect(
      throttle.assertAllowed('a@example.com', '2.2.2.2'),
    ).resolves.toBeUndefined();
    await expect(
      throttle.assertAllowed('b@example.com', '1.1.1.1'),
    ).resolves.toBeUndefined();
  });

  it('a successful sign-in resets the counter', async () => {
    await fail(ACCOUNT_FAILURE_LIMIT - 1);
    await throttle.reset('a@example.com', '1.1.1.1');
    expect(await fail(ACCOUNT_FAILURE_LIMIT - 1)).not.toContain(true);
  });

  it('limits failures per IP across accounts at 50 with RATE_LIMITED', async () => {
    for (let i = 0; i < IP_FAILURE_LIMIT - 1; i++) {
      await throttle.recordFailure(`user${i}@example.com`, '9.9.9.9');
    }
    await expect(
      throttle.assertAllowed('x@example.com', '9.9.9.9'),
    ).resolves.toBeUndefined();
    await throttle.recordFailure('last@example.com', '9.9.9.9');
    await expect(
      throttle.assertAllowed('x@example.com', '9.9.9.9'),
    ).rejects.toMatchObject({
      status: 429,
      code: 'RATE_LIMITED',
    });
  });

  it('keeps no email address in Redis', async () => {
    await fail(1, 'secret.person@example.com');
    const keys = await raw.keys('idtest:unit:*');
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.join()).not.toContain('secret');
  });
});
