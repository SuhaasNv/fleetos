import { bootstrap } from '@fleetos/nest-kit';
import { AppModule } from './app.module';

void bootstrap(AppModule, {
  serviceName: 'identity-service',
  port: Number(process.env.PORT ?? 4001),
});
