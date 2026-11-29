import { NestFactory } from '@nestjs/core';
// Not nest-kit's bootstrap(): the gateway turns off Nest's body parser so request bodies are
// forwarded byte for byte (payment webhooks need the raw body).
import { logger, NestLogger, setServiceName } from '@fleetos/nest-kit';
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
