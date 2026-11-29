import { z } from 'zod';

export const configSchema = z.object({
  DATABASE_URL: z.string().min(1),
  IDENTITY_URL: z.url(),
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535),
  MAIL_FROM: z.string().min(1),
});

export type Config = z.infer<typeof configSchema>;

export const CONFIG = Symbol('CONFIG');
