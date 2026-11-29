import type { PipeTransform } from '@nestjs/common';
import type { ZodType } from 'zod';
import { problem } from './problem';

/** `@Body(new ZodValidationPipe(schema))` or `@Query(...)`: returns the parsed value or throws 422. */
export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;
    throw problem(
      'VALIDATION_FAILED',
      422,
      'Validation failed',
      'One or more fields are invalid.',
      result.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        code: issue.code.toUpperCase(),
        message: issue.message,
      })),
    );
  }
}
