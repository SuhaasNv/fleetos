import type { Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestLogger, logger, setServiceName } from './logger';

/** A service's whole main.ts: `bootstrap(AppModule, { serviceName: 'identity-service', port: 4001 })`. */
export async function bootstrap(
  appModule: Type<unknown>,
  options: { serviceName: string; port: number },
): Promise<void> {
  setServiceName(options.serviceName);
  try {
    const app = await NestFactory.create(appModule, {
      logger: new NestLogger(),
    });
    app.enableShutdownHooks();
    await app.listen(options.port, '0.0.0.0');
  } catch (error) {
    logger.fatal({ err: error }, 'failed to start');
    process.exit(1);
  }
}
