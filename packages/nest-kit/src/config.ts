import type { ZodType, z } from 'zod';

/** Validates `process.env` at start-up; throws listing every missing or invalid key. */
export function loadConfig<S extends ZodType>(schema: S): z.infer<S> {
  const result = schema.safeParse(process.env);
  if (result.success) return result.data;
  const keys = result.error.issues
    .map((i) => `${i.path.join('.')} (${i.message})`)
    .join(', ');
  throw new Error(`Invalid environment configuration: ${keys}`);
}
