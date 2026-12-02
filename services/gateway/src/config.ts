import { z } from 'zod';

const positive = (fallback: number) =>
  z.coerce.number().int().positive().default(fallback);

export const configSchema = z.object({
  PORT: positive(4000),
  IDENTITY_URL: z.url().default('http://localhost:4001'),
  FLEET_URL: z.url().default('http://localhost:4002'),
  REDIS_URL: z.string().min(1).default('redis://127.0.0.1:6379'),
  REDIS_KEY_PREFIX: z.string().default(''),
  UPSTREAM_TIMEOUT_MS: positive(5000),
  RATE_LIMIT_LOGIN_PER_MINUTE: positive(20),
  RATE_LIMIT_REGISTER_PER_HOUR: positive(10),
  RATE_LIMIT_FORGOT_PER_HOUR: positive(5),
  RATE_LIMIT_DEFAULT_PER_MINUTE: positive(300),
});

export type Config = z.infer<typeof configSchema>;

export const CONFIG = Symbol('CONFIG');
export const REDIS = Symbol('REDIS');
