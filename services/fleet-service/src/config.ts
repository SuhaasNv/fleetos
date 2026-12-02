import { loadConfig } from '@fleetos/nest-kit';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  // Identity's public keys (ADR-0012).
  IDENTITY_JWKS_URL: z
    .url()
    .default('http://localhost:4001/.well-known/jwks.json'),
  // Vehicle photos (ADR-0022). Relative paths are from the working directory.
  PHOTO_DIR: z.string().min(1).default('.data/photos'),
  // Prefix for every Redis key. Empty in real environments; tests set one.
  REDIS_KEY_PREFIX: z.string().default(''),
});

export type Config = z.infer<typeof schema>;

export const CONFIG = Symbol('CONFIG');

export const configProvider = {
  provide: CONFIG,
  useFactory: (): Config => loadConfig(schema),
};
