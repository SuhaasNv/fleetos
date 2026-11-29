import { Inject, Injectable } from '@nestjs/common';
import { problem } from '@fleetos/nest-kit';
import argon2 from 'argon2';
import isCommonPassword from 'password-blacklist/in-memory';
import { z } from 'zod';
import { CONFIG, type Config } from './config';
import { RetryAfterError } from './retry-after';

/** FR-IAM-010: 15 to 128 characters, not a common password. No composition rules. */
export const passwordSchema = z
  .string()
  .min(15, 'Use at least 15 characters.')
  .max(128, 'Use at most 128 characters.')
  .refine(
    (p) => !isCommonPassword(p) && !isCommonPassword(p.toLowerCase()),
    'This password is too common. Choose a different one.',
  );

/**
 * Argon2id hashing (NFR-SEC-001, ADR-0020) with bounded concurrency: at most `max` hashes run at
 * once, up to `queueLimit` more wait, anything beyond that is rejected with 503 BUSY.
 */
@Injectable()
export class PasswordService {
  private active = 0;
  private readonly waiting: Array<() => void> = [];
  private dummyHash?: Promise<string>;
  private readonly options;

  constructor(@Inject(CONFIG) private readonly config: Config) {
    this.options = {
      type: argon2.argon2id,
      memoryCost: config.ARGON2_MEMORY_KIB,
      timeCost: config.ARGON2_TIME_COST,
      parallelism: 1,
      hashLength: 32,
      saltLength: 16,
    } as const;
  }

  hash(password: string): Promise<string> {
    return this.limited(() => argon2.hash(password, this.options));
  }

  verify(hash: string, password: string): Promise<boolean> {
    return this.limited(() => argon2.verify(hash, password));
  }

  /** True when the stored hash uses older or weaker parameters than the current ones. */
  needsRehash(hash: string): boolean {
    return argon2.needsRehash(hash, this.options);
  }

  /** Spends the same time as a real check, for sign-ins with an unknown email. */
  async verifyDummy(password: string): Promise<void> {
    this.dummyHash ??= this.hash('dummy password, never matches anything');
    await this.verify(await this.dummyHash, password);
  }

  private async limited<T>(work: () => Promise<T>): Promise<T> {
    if (this.active >= this.config.ARGON2_MAX_CONCURRENCY) {
      if (this.waiting.length >= this.config.ARGON2_QUEUE_LIMIT) {
        throw new RetryAfterError(
          1,
          problem('BUSY', 503, 'The service is busy, try again shortly'),
        );
      }
      // The finishing task hands its slot to us, so `active` stays unchanged.
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    } else {
      this.active++;
    }
    try {
      return await work();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.active--;
    }
  }
}
