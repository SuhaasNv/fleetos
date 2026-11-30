import { cpus } from 'node:os';
import { loadConfig } from '@fleetos/nest-kit';
import { z } from 'zod';

const schema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    DATABASE_URL: z.string().min(1),
    REDIS_URL: z.string().min(1),
    NOTIFICATION_URL: z.url().default('http://localhost:4005'),
    WEB_BASE_URL: z.url().default('http://localhost:5173'),
    // Where invitation links point (the fleet app's accept-invitation page).
    FLEET_WEB_BASE_URL: z.url().default('http://localhost:5174'),
    // An empty value (as in .env.example) means "not set".
    JWT_PRIVATE_KEY: z.preprocess(
      (v) => (v === '' ? undefined : v),
      z.string().min(1).optional(),
    ),
    // 32 random bytes, base64 (`openssl rand -base64 32`): encrypts MFA secrets at rest.
    // Optional in development (a temporary key is generated); required in production.
    MFA_ENCRYPTION_KEY: z.preprocess(
      (v) => (v === '' ? undefined : v),
      z
        .string()
        .refine((v) => Buffer.from(v, 'base64').length === 32, {
          message: 'must be 32 bytes, base64-encoded',
        })
        .optional(),
    ),
    // Google sign-in (ADR-0021). Off unless both the client ID and the secret are set.
    GOOGLE_CLIENT_ID: z.preprocess(
      (v) => (v === '' ? undefined : v),
      z.string().min(1).optional(),
    ),
    GOOGLE_CLIENT_SECRET: z.preprocess(
      (v) => (v === '' ? undefined : v),
      z.string().min(1).optional(),
    ),
    GOOGLE_REDIRECT_URI: z
      .url()
      .default('http://localhost:5173/v1/auth/google/callback'),
    // Google's real endpoints; tests point these at a fake.
    GOOGLE_AUTH_URL: z
      .url()
      .default('https://accounts.google.com/o/oauth2/v2/auth'),
    GOOGLE_TOKEN_URL: z.url().default('https://oauth2.googleapis.com/token'),
    GOOGLE_JWKS_URL: z
      .url()
      .default('https://www.googleapis.com/oauth2/v3/certs'),
    GOOGLE_ISSUER: z.string().default('https://accounts.google.com'),
    // Prefix for every Redis key. Empty in real environments; tests set one.
    REDIS_KEY_PREFIX: z.string().default(''),
    // Argon2id (ADR-0020). Memory is tunable because the right value depends on the container size.
    ARGON2_MEMORY_KIB: z.coerce.number().int().min(19456).default(196608),
    ARGON2_TIME_COST: z.coerce.number().int().min(2).default(2),
    ARGON2_MAX_CONCURRENCY: z.coerce
      .number()
      .int()
      .min(1)
      .default(() => cpus().length),
    ARGON2_QUEUE_LIMIT: z.coerce.number().int().min(0).default(50),
  })
  .refine((c) => c.NODE_ENV !== 'production' || c.JWT_PRIVATE_KEY, {
    path: ['JWT_PRIVATE_KEY'],
    message: 'required in production',
  })
  .refine((c) => c.NODE_ENV !== 'production' || c.MFA_ENCRYPTION_KEY, {
    path: ['MFA_ENCRYPTION_KEY'],
    message: 'required in production',
  });

export type Config = z.infer<typeof schema>;

export const CONFIG = Symbol('CONFIG');

export const configProvider = {
  provide: CONFIG,
  useFactory: (): Config => loadConfig(schema),
};
