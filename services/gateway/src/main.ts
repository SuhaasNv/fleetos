import { NestFactory } from '@nestjs/core';
// Deep import: nest-kit's bootstrap() cannot turn off Nest's body parser, and the gateway must
// forward request bodies byte for byte. Replace with bootstrap() once it accepts Nest options.
import {
  logger,
  NestLogger,
  setServiceName,
} from '@fleetos/nest-kit/dist/logger';
import { AppModule } from './app.module';

async function main(): Promise<void> {
  setServiceName('gateway');
  try {
    const app = await NestFactory.create(AppModule, {
      logger: new NestLogger(),
      bodyParser: false,
    });
    app.enableShutdownHooks();
    await app.listen(Number(process.env.PORT ?? 4000), '0.0.0.0');
  } catch (error) {
    logger.fatal({ err: error }, 'failed to start');
    process.exit(1);
  }
}

void main();
