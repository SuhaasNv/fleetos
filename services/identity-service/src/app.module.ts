import { Module } from '@nestjs/common';
import { NestKitModule } from '@fleetos/nest-kit';

@Module({ imports: [NestKitModule] })
export class AppModule {}
