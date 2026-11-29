import { AsyncLocalStorage } from 'node:async_hooks';
import type { NextFunction, Request, Response } from 'express';
import { v7 as uuidv7, validate } from 'uuid';
import { logger } from './logger';

const storage = new AsyncLocalStorage<string>();

/** The current request's correlation ID; send it on outgoing calls as `X-Correlation-Id`. */
export function getCorrelationId(): string | undefined {
  return storage.getStore();
}

export function correlationMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const incoming = req.header('x-correlation-id');
  const id = incoming !== undefined && validate(incoming) ? incoming : uuidv7();
  res.setHeader('X-Correlation-Id', id);
  storage.run(id, () => {
    const started = Date.now();
    res.on('finish', () => {
      logger.info(
        {
          method: req.method,
          path: req.path,
          status: res.statusCode,
          ms: Date.now() - started,
        },
        'request',
      );
    });
    next();
  });
}
