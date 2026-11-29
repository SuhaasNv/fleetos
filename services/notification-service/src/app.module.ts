import { Module } from '@nestjs/common';
import { loadConfig, NestKitModule } from '@fleetos/nest-kit';
import { CONFIG, configSchema } from './config';
import { EmailsController } from './emails.controller';
import { EmailsService } from './emails.service';
import { PrismaService } from './prisma.service';

@Module({
  imports: [NestKitModule],
  controllers: [EmailsController],
  providers: [
    { provide: CONFIG, useFactory: () => loadConfig(configSchema) },
    PrismaService,
    EmailsService,
  ],
})
export class AppModule {}
