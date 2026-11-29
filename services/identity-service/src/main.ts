import { bootstrap } from '@fleetos/nest-kit';
import { availableParallelism } from 'node:os';
import { AppModule } from './app.module';

// Argon2 hashing runs on libuv's thread pool (default 4 threads); size it to the CPU count so the
// concurrency limit in PasswordService, not the pool, decides how many hashes run at once.
process.env.UV_THREADPOOL_SIZE ??= String(Math.max(4, availableParallelism()));

void bootstrap(AppModule, {
  serviceName: 'identity-service',
  port: Number(process.env.PORT ?? 4001),
});
