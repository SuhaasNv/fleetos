import { type Server, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Redis } from 'ioredis';
import request from 'supertest';
import { AppModule } from '../app.module';
import { PrismaService } from '../infra';

export interface SentEmail {
  template: string;
  recipientUserId?: string;
  recipientEmail?: string;
  data: {
    link?: string;
    unblockAt?: string;
    operatorName?: string;
    role?: string;
    expiresAt?: string;
  };
}

/** A stand-in for the notification service that records what identity asks it to send. */
export class NotificationStub {
  readonly emails: SentEmail[] = [];
  status = 202;
  private server: Server = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk: Buffer) => (body += chunk.toString()));
    req.on('end', () => {
      this.emails.push(JSON.parse(body) as SentEmail);
      res.statusCode = this.status;
      res.end();
    });
  });

  async start(): Promise<void> {
    await new Promise<void>((resolve) =>
      this.server.listen(0, '127.0.0.1', resolve),
    );
    process.env.NOTIFICATION_URL = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  async stop(): Promise<void> {
    await new Promise((resolve) => this.server.close(resolve));
  }

  /** Waits for the nth (1-based) email of a template; emails are sent without blocking the request. */
  async waitFor(template: string, count = 1): Promise<SentEmail> {
    for (let i = 0; i < 100; i++) {
      const found = this.emails.filter((e) => e.template === template);
      if (found.length >= count) return found[count - 1] as SentEmail;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error(`no ${template} email arrived`);
  }

  count(template: string): number {
    return this.emails.filter((e) => e.template === template).length;
  }
}

export const tokenFromLink = (email: SentEmail): string =>
  new URL(email.data.link ?? '').searchParams.get('token') ?? '';

/** The Set-Cookie header values of a supertest response. */
export const setCookies = (res: {
  headers: Record<string, unknown>;
}): string[] => (res.headers['set-cookie'] as string[] | undefined) ?? [];

export const STRONG_PASSWORD = 'correct horse battery staple';
export const OTHER_PASSWORD = 'another long passphrase here';

export interface Harness {
  app: INestApplication;
  http: ReturnType<typeof request>;
  prisma: PrismaService;
  notification: NotificationStub;
  /** Clears every table and every test Redis key, and forgets recorded emails. */
  reset(): Promise<void>;
  close(): Promise<void>;
}

export async function startHarness(): Promise<Harness> {
  const notification = new NotificationStub();
  await notification.start();
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication();
  await app.init();
  const prisma = app.get(PrismaService);
  const raw = new Redis(process.env.REDIS_URL ?? '');

  const reset = async (): Promise<void> => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE "user", "role_assignment", "session", "refresh_token", "one_time_token", "audit_record" CASCADE',
    );
    const keys = await raw.keys('idtest:*');
    if (keys.length > 0) await raw.del(...keys);
    notification.emails.length = 0;
    notification.status = 202;
  };

  return {
    app,
    http: request(app.getHttpServer()),
    prisma,
    notification,
    reset,
    close: async () => {
      await app.close();
      await notification.stop();
      await raw.quit();
    },
  };
}

/** Registers, verifies the email and signs in; returns what later requests need. */
export async function signedInUser(
  h: Harness,
  email = 'ada@example.com',
  client: 'web' | 'fleet' | 'admin' = 'web',
  ip = '203.0.113.5',
) {
  await h.http
    .post('/v1/auth/register')
    .send({
      email,
      password: STRONG_PASSWORD,
      fullName: 'Ada Lovelace',
      acceptTerms: true,
    })
    .expect(201);
  const login = await h.http
    .post('/v1/auth/login')
    .set('X-Forwarded-For', ip)
    .send({ email, password: STRONG_PASSWORD, client })
    .expect(200);
  const cookie = (login.headers['set-cookie'] as unknown as string[])[0]?.split(
    ';',
  )[0] as string;
  return {
    accessToken: login.body.accessToken as string,
    userId: login.body.user.id as string,
    cookie,
    bearer: `Bearer ${login.body.accessToken as string}`,
  };
}
