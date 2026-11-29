import { execSync } from 'node:child_process';
import { TEST_DATABASE_URL } from './env';

/** Applies the committed migrations to the isolated `test` schema. */
export default function globalSetup(): void {
  execSync('npx prisma migrate deploy', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
  });
}
