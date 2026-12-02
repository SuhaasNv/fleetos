// Test environment. Tests use their own PostgreSQL schema and Redis key prefix, so they never
// touch another builder's data in the shared Compose containers.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??=
  'postgresql://fleet:local-only-fleet@127.0.0.1:5432/fleet_db?schema=test';
process.env.REDIS_URL ??= 'redis://127.0.0.1:6379';
process.env.REDIS_KEY_PREFIX = 'fleettest:';
