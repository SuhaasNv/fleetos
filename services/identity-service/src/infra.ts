import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';
import { CONFIG, type Config } from './config';
import { PrismaClient } from '../generated/prisma';

/** Database access. `?schema=x` in DATABASE_URL (used by tests) selects a schema; public stays on the path so citext resolves. */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(@Inject(CONFIG) config: Config) {
    const url = new URL(config.DATABASE_URL);
    const schema = url.searchParams.get('schema');
    if (schema)
      url.searchParams.set('options', `-c search_path=${schema},public`);
    super({ datasourceUrl: url.toString() });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}

@Injectable()
export class RedisService extends Redis implements OnModuleDestroy {
  constructor(@Inject(CONFIG) config: Config) {
    super(config.REDIS_URL, {
      keyPrefix: config.REDIS_KEY_PREFIX,
      maxRetriesPerRequest: 1,
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.quit();
  }
}
