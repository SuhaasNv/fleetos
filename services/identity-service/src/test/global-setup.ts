import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { Client } from 'pg';

const DEFAULT_URL =
  'postgresql://identity:local-only-identity@127.0.0.1:5432/identity_db?schema=test';

/** Recreates the test schema and applies the committed migrations to it. */
export default async function globalSetup(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL ?? DEFAULT_URL;
  const url = new URL(databaseUrl);
  const schema = url.searchParams.get('schema');
  if (!schema || schema === 'public') {
    throw new Error('Tests need DATABASE_URL with ?schema=<not public>');
  }
  url.searchParams.delete('schema');
  const client = new Client({ connectionString: url.toString() });
  await client.connect();
  try {
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await client.query(`CREATE SCHEMA "${schema}"`);
  } finally {
    await client.end();
  }
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    cwd: join(__dirname, '..', '..'),
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'pipe',
  });
}
