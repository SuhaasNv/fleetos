import argon2 from 'argon2';
import type { Config } from './config';
import { PasswordService, passwordSchema } from './password.service';

const config = (over: Partial<Config> = {}): Config =>
  ({
    ARGON2_MEMORY_KIB: 19456,
    ARGON2_TIME_COST: 2,
    ARGON2_MAX_CONCURRENCY: 2,
    ARGON2_QUEUE_LIMIT: 2,
    ...over,
  }) as Config;

describe('password rules (FR-IAM-010)', () => {
  const issue = (password: string) =>
    passwordSchema.safeParse(password).error?.issues[0]?.message;

  it('rejects fewer than 15 characters', () => {
    expect(issue('fourteen-chars')).toMatch(/at least 15/);
  });
  it('accepts exactly 15 and exactly 128 characters', () => {
    expect(passwordSchema.safeParse('x7#kQ9!mZ2@pL4w').success).toBe(true);
    expect(passwordSchema.safeParse('aB3$'.repeat(32)).success).toBe(true);
  });
  it('rejects more than 128 characters', () => {
    expect(issue('a'.repeat(129))).toMatch(/at most 128/);
  });
  it('rejects a common password, in any letter case', () => {
    // Both are 15+ characters and in the SecLists list.
    expect(issue('qazwsxedcrfvtgb')).toMatch(/too common/);
    expect(issue('PasswordPassword')).toMatch(/too common/);
    expect(issue('QAZWSXEDCRFVTGB')).toMatch(/too common/);
  });
  it('asks for no character classes', () => {
    expect(passwordSchema.safeParse('only lowercase words here').success).toBe(
      true,
    );
  });
});

describe('PasswordService', () => {
  it('produces an Argon2id PHC string with the configured parameters', async () => {
    const hash = await new PasswordService(config()).hash(
      'a long enough password',
    );
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    const [, , , , salt, digest] = hash.split('$');
    expect(Buffer.from(salt ?? '', 'base64').length).toBe(16);
    expect(Buffer.from(digest ?? '', 'base64').length).toBe(32);
  });

  it('verifies the right password and rejects a wrong one', async () => {
    const service = new PasswordService(config());
    const hash = await service.hash('a long enough password');
    expect(await service.verify(hash, 'a long enough password')).toBe(true);
    expect(await service.verify(hash, 'a different password!')).toBe(false);
  });

  it('flags hashes made with weaker parameters for an upgrade', async () => {
    const old = await argon2.hash('pw', {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });
    expect(new PasswordService(config()).needsRehash(old)).toBe(false);
    expect(
      new PasswordService(config({ ARGON2_MEMORY_KIB: 32768 })).needsRehash(
        old,
      ),
    ).toBe(true);
  });

  it('runs at most N hashes at once, queues some, and answers 503 BUSY beyond the queue', async () => {
    const service = new PasswordService(
      config({ ARGON2_MAX_CONCURRENCY: 1, ARGON2_QUEUE_LIMIT: 1 }),
    );
    // One runs, one waits, the third finds the queue full.
    const results = await Promise.allSettled([
      service.hash('first password value'),
      service.hash('second password value'),
      service.hash('third password value'),
    ]);
    expect(results.map((r) => r.status)).toEqual([
      'fulfilled',
      'fulfilled',
      'rejected',
    ]);
    expect(results[2]).toMatchObject({
      reason: { code: 'BUSY', status: 503, retryAfterSeconds: 1 },
    });
    // The slot is free again afterwards.
    await expect(service.hash('fourth password value')).resolves.toMatch(
      /^\$argon2id/,
    );
  });
});
