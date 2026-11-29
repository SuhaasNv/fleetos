import {
  Global,
  type MiddlewareConsumer,
  Module,
  type NestModule,
} from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { correlationMiddleware } from './correlation';
import { HealthController, HealthService } from './health';
import { ProblemFilter } from './problem';

@Global()
@Module({
  controllers: [HealthController],
  providers: [HealthService, { provide: APP_FILTER, useClass: ProblemFilter }],
  exports: [HealthService],
})
export class NestKitModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(correlationMiddleware).forRoutes('{*path}');
  }
}
