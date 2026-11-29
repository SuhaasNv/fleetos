// Test environment. Tests use their own PostgreSQL schema and Redis key prefix, so they never
// touch another builder's data in the shared Compose containers.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??=
  'postgresql://identity:local-only-identity@127.0.0.1:5432/identity_db?schema=test';
process.env.REDIS_URL ??= 'redis://127.0.0.1:6379';
process.env.REDIS_KEY_PREFIX = 'idtest:';
process.env.WEB_BASE_URL = 'http://localhost:5173';
// Light hashing keeps the suite fast; the production default is in config.ts and ADR-0020.
process.env.ARGON2_MEMORY_KIB = '19456';
delete process.env.JWT_PRIVATE_KEY;
process.env.MFA_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64'); // test key only
