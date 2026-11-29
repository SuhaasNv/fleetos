import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
} from '@nestjs/common';
import type { Response } from 'express';
import { getCorrelationId } from './correlation';
import { logger } from './logger';

export interface FieldError {
  field: string;
  code: string;
  message: string;
}

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  code: string;
  detail?: string;
  correlationId: string;
  errors: FieldError[];
}

/** Throw via `problem()`: `throw problem('VEHICLE_NOT_AVAILABLE', 409, 'This car was just booked')`. */
export class AppError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    readonly title: string,
    readonly detail?: string,
    readonly errors: FieldError[] = [],
  ) {
    super(title);
  }
}

export function problem(
  code: string,
  status: number,
  title: string,
  detail?: string,
  errors?: FieldError[],
): AppError {
  return new AppError(code, status, title, detail, errors);
}

const STATUS_CODES: Record<number, [code: string, title: string]> = {
  400: ['BAD_REQUEST', 'Bad request'],
  401: ['UNAUTHENTICATED', 'Authentication required'],
  403: ['FORBIDDEN', 'Not allowed'],
  404: ['NOT_FOUND', 'Not found'],
  405: ['METHOD_NOT_ALLOWED', 'Method not allowed'],
  409: ['CONFLICT', 'Conflict'],
  413: ['PAYLOAD_TOO_LARGE', 'Payload too large'],
  415: ['UNSUPPORTED_MEDIA_TYPE', 'Unsupported media type'],
  422: ['VALIDATION_FAILED', 'Validation failed'],
  429: ['RATE_LIMITED', 'Too many requests'],
  503: ['SERVICE_UNAVAILABLE', 'Service unavailable'],
};

function fromStatus(status: number, detail?: string): AppError {
  const [code, title] = STATUS_CODES[status] ?? [
    `HTTP_${status}`,
    status >= 500 ? 'Server error' : 'Request failed',
  ];
  return problem(code, status, title, detail);
}

function toAppError(exception: unknown): AppError {
  if (exception instanceof AppError) return exception;
  if (exception instanceof HttpException) {
    return fromStatus(exception.getStatus(), exception.message);
  }
  // Express middleware errors (e.g. malformed JSON from body-parser) carry a 4xx status.
  if (exception instanceof Error) {
    const status = (exception as { status?: unknown }).status;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      return fromStatus(status, exception.message);
    }
  }
  logger.error({ err: exception }, 'unhandled error');
  return problem('INTERNAL_ERROR', 500, 'Something went wrong');
}

export function toProblemDetails(exception: unknown): ProblemDetails {
  const e = toAppError(exception);
  return {
    type: `https://docs.fleetos.dev/errors/${e.code.toLowerCase().replaceAll('_', '-')}`,
    title: e.title,
    status: e.status,
    code: e.code,
    ...(e.detail !== undefined && { detail: e.detail }),
    correlationId: getCorrelationId() ?? '',
    errors: e.errors,
  };
}

@Catch()
export class ProblemFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const body = toProblemDetails(exception);
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(body.status)
      .type('application/problem+json')
      .json(body);
  }
}
