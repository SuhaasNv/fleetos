// Integration tests never touch the default schema.
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://notification:local-only-notification@127.0.0.1:5432/notification_db?schema=test';

export const MAILPIT_API =
  process.env.MAILPIT_API ?? 'http://127.0.0.1:8025/api/v1';
