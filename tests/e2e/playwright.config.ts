import { resolve } from 'node:path';
import { defineConfig } from '@playwright/test';

const root = resolve(__dirname, '../..');
const reuse = !process.env.CI;

// The web apps are the Vite dev servers; they proxy /v1 to the gateway on port 4000.
export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  timeout: 240_000,
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never' }]]
    : [['list']],
  use: { trace: 'retain-on-failure' },
  webServer: [
    {
      command: 'pnpm --filter @fleetos/customer-web dev',
      cwd: root,
      url: 'http://localhost:5173',
      reuseExistingServer: reuse,
      timeout: 60_000,
    },
    {
      command: 'pnpm --filter @fleetos/fleet-web dev',
      cwd: root,
      url: 'http://localhost:5174',
      reuseExistingServer: reuse,
      timeout: 60_000,
    },
  ],
});
