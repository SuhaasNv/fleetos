import {
  type MiddlewareConsumer,
  Module,
  type NestModule,
  type OnApplicationShutdown,
  type OnModuleInit,
  Inject,
} from '@nestjs/common';
import { HealthService, loadConfig, NestKitModule } from '@fleetos/nest-kit';
import type { NextFunction, Request, Response } from 'express';
import Redis from 'ioredis';
import { AuthService } from './auth';
import { CONFIG, type Config, configSchema, REDIS } from './config';
import { ProxyController, setSecurityHeaders } from './proxy.controller';
import { RateLimiter } from './rate-limit';

@Module({
  imports: [NestKitModule],
  controllers: [ProxyController],
  providers: [
    { provide: CONFIG, useFactory: () => loadConfig(configSchema) },
    {
      provide: REDIS,
      inject: [CONFIG],
      // Fail fast instead of queueing commands while Redis is down; the callers decide open or closed.
      useFactory: (cfg: Config) =>
        new Redis(cfg.REDIS_URL, {
          keyPrefix: cfg.REDIS_KEY_PREFIX,
          lazyConnect: true,
          enableOfflineQueue: false,
          maxRetriesPerRequest: 1,
          commandTimeout: 1000,
        }),
    },
    AuthService,
    RateLimiter,
  ],
})
export class AppModule
  implements NestModule, OnModuleInit, OnApplicationShutdown
{
  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    private readonly health: HealthService,
  ) {}

  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply((req: Request, res: Response, next: NextFunction) => {
        setSecurityHeaders(req, res);
        next();
      })
      .forRoutes('{*path}');
  }

  async onModuleInit(): Promise<void> {
    this.redis.on('error', () => undefined); // reconnects on its own; failures surface per command
    await this.redis.connect().catch(() => undefined);
    this.health.register('redis', () => this.redis.ping());
  }

  async onApplicationShutdown(): Promise<void> {
    await this.redis.quit().catch(() => this.redis.disconnect());
  }
}
