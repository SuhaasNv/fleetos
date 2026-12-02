import { Controller, Get, Injectable } from '@nestjs/common';
import { logger } from './logger';
import { problem } from './problem';

export type ReadinessCheck = () => Promise<unknown>;

@Injectable()
export class HealthService {
  private readonly checks = new Map<string, ReadinessCheck>();

  /** Call once per check, e.g. in onModuleInit: `health.register('database', () => db.ping())`. */
  register(name: string, check: ReadinessCheck): void {
    this.checks.set(name, check);
  }

  async ready(): Promise<{ status: 'ok' }> {
    const names = [...this.checks.keys()];
    const results = await Promise.allSettled(
      [...this.checks.values()].map((check) => check()),
    );
    const failed = names.filter((_, i) => results[i]?.status === 'rejected');
    if (failed.length > 0) {
      logger.error({ failed }, 'readiness check failed');
      throw problem(
        'NOT_READY',
        503,
        'Service not ready',
        `Failed checks: ${failed.join(', ')}`,
        failed.map((field) => ({
          field,
          code: 'CHECK_FAILED',
          message: `${field} is unavailable`,
        })),
      );
    }
    return { status: 'ok' };
  }
}

export interface LiveStatus {
  status: 'ok';
  version: string;
  commit: string;
}

@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get()
  live(): LiveStatus {
    return {
      status: 'ok',
      version: process.env.APP_VERSION ?? 'dev',
      commit: process.env.GIT_SHA ?? 'unknown',
    };
  }

  @Get('ready')
  ready(): Promise<{ status: 'ok' }> {
    return this.health.ready();
  }
}
