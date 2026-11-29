import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { HealthService } from '@fleetos/nest-kit';
import { PrismaClient } from '../generated/prisma';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor(private readonly health: HealthService) {
    super();
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    this.health.register('database', () => this.$queryRaw`SELECT 1`);
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
