import { bootstrap } from '@fleetos/nest-kit';
import { AppModule } from './app.module';

void bootstrap(AppModule, {
  serviceName: 'notification-service',
  port: Number(process.env.PORT ?? 4005),
});
