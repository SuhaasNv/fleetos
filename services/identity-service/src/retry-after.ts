import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { AppError } from '@fleetos/nest-kit';
import type { Response } from 'express';
import { type Observable, catchError } from 'rxjs';

/** A problem that tells the client when to try again (429 and 503). */
export class RetryAfterError extends AppError {
  constructor(
    readonly retryAfterSeconds: number,
    error: AppError,
  ) {
    super(error.code, error.status, error.title, error.detail, error.errors);
  }
}

/** Copies `RetryAfterError.retryAfterSeconds` into the Retry-After header; the global filter writes the body. */
@Injectable()
export class RetryAfterInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      catchError((error: unknown) => {
        if (error instanceof RetryAfterError) {
          context
            .switchToHttp()
            .getResponse<Response>()
            .setHeader('Retry-After', String(error.retryAfterSeconds));
        }
        throw error;
      }),
    );
  }
}
