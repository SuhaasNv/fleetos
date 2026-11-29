import type { Writable } from 'node:stream';
import type { LoggerService } from '@nestjs/common';
import pino, { type Logger } from 'pino';
import { getCorrelationId } from './correlation';

let serviceName = 'unknown';

export function setServiceName(name: string): void {
  serviceName = name;
}

const REDACTED_KEYS = [
  'password',
  'newPassword',
  'currentPassword',
  'token',
  'refreshToken',
  'authorization',
  'cookie',
  'set-cookie',
];

// The key at the top level and up to three levels deep (e.g. req.headers.cookie).
const redact = REDACTED_KEYS.flatMap((key) =>
  ['', '*.', '*.*.', '*.*.*.'].map((prefix) => `${prefix}["${key}"]`),
);

export function createLogger(destination?: Writable): Logger {
  return pino(
    {
      base: null,
      timestamp: pino.stdTimeFunctions.isoTime,
      formatters: { level: (label) => ({ level: label }) },
      mixin: () => ({
        service: serviceName,
        correlationId: getCorrelationId(),
      }),
      redact: { paths: redact, censor: '[REDACTED]' },
    },
    destination,
  );
}

export const logger = createLogger();

/** Routes Nest's own log calls (startup, route mapping) through pino. */
export class NestLogger implements LoggerService {
  log(message: unknown, context?: string): void {
    logger.info({ context }, String(message));
  }
  error(message: unknown, stack?: string, context?: string): void {
    logger.error({ context, stack }, String(message));
  }
  warn(message: unknown, context?: string): void {
    logger.warn({ context }, String(message));
  }
  debug(message: unknown, context?: string): void {
    logger.debug({ context }, String(message));
  }
  verbose(message: unknown, context?: string): void {
    logger.trace({ context }, String(message));
  }
}
