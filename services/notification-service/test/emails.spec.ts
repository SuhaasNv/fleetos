import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '../generated/prisma';
import request from 'supertest';
import { v7 as uuidv7 } from 'uuid';
import { AppModule } from '../src/app.module';
import { EmailsService } from '../src/emails.service';
import { MAILPIT_API, TEST_DATABASE_URL } from './env';

interface MailpitSummary {
  ID: string;
  To: { Address: string }[];
  Subject: string;
}
interface MailpitMessage {
  HTML: string;
  Text: string;
  From: { Address: string };
}

const MISSING_USER = uuidv7();
const LINK = 'http://localhost:5173/verify-email?token=test-token';

let identity: Server;
let identityUrl: string;
let prisma: PrismaClient;
const apps: INestApplication[] = [];

const emailOf = (userId: string): string => `${userId}@example.test`;

async function freeClosedPort(): Promise<number> {
  const s = createServer();
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  const { port } = s.address() as AddressInfo;
  await new Promise((r) => s.close(r));
  return port;
}

async function makeApp(smtpPort = 1025): Promise<INestApplication> {
  Object.assign(process.env, {
    DATABASE_URL: TEST_DATABASE_URL,
    IDENTITY_URL: identityUrl,
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: String(smtpPort),
    MAIL_FROM: 'FleetOS <no-reply@fleetos.local>',
  });
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication();
  await app.init();
  apps.push(app);
  return app;
}

async function mailFor(userId: string): Promise<MailpitSummary[]> {
  const res = await fetch(`${MAILPIT_API}/messages`);
  const { messages } = (await res.json()) as { messages: MailpitSummary[] };
  return messages.filter((m) =>
    m.To.some((t) => t.Address === emailOf(userId)),
  );
}

function send(
  app: INestApplication,
  body: Record<string, unknown>,
): request.Test {
  return request(app.getHttpServer()).post('/internal/v1/emails').send(body);
}

beforeAll(async () => {
  identity = createServer((req, res) => {
    const match = /^\/internal\/v1\/users\/([^/]+)\/contact$/.exec(
      req.url ?? '',
    );
    if (!match?.[1] || match[1] === MISSING_USER) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({ email: emailOf(match[1]), fullName: 'Test User' }),
    );
  });
  await new Promise<void>((r) => identity.listen(0, '127.0.0.1', r));
  identityUrl = `http://127.0.0.1:${(identity.address() as AddressInfo).port}`;
  prisma = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
});

beforeEach(async () => {
  await prisma.notification.deleteMany();
});

afterAll(async () => {
  for (const app of apps) await app.close();
  await prisma.$disconnect();
  await new Promise((r) => identity.close(r));
  await fetch(`${MAILPIT_API}/messages`, { method: 'DELETE' });
});

describe('POST /internal/v1/emails', () => {
  it('sends verify-email through Mailpit and marks the row SENT', async () => {
    const app = await makeApp();
    const recipientUserId = uuidv7();
    const sourceId = uuidv7();

    await send(app, {
      sourceId,
      template: 'verify-email',
      recipientUserId,
      data: { link: LINK },
    }).expect(202);
    await app.get(EmailsService).drain();

    const [summary, ...rest] = await mailFor(recipientUserId);
    expect(rest).toHaveLength(0);
    expect(summary?.Subject).toBe('Confirm your email');
    const msg = (await (
      await fetch(`${MAILPIT_API}/message/${summary?.ID}`)
    ).json()) as MailpitMessage;
    expect(msg.From.Address).toBe('no-reply@fleetos.local');
    expect(msg.HTML).toContain(LINK);
    expect(msg.Text).toContain(LINK);

    const row = await prisma.notification.findUniqueOrThrow({
      where: { sourceEventId: sourceId },
    });
    expect(row).toMatchObject({
      status: 'SENT',
      attempts: 1,
      templateKey: 'verify-email',
      recipientUserId,
      lastError: null,
    });
    expect(row.providerMessageId).toEqual(expect.any(String));
    expect(row.sentAt).not.toBeNull();
  });

  it('sends one email for a repeated sourceId', async () => {
    const app = await makeApp();
    const body = {
      sourceId: uuidv7(),
      template: 'password-changed',
      recipientUserId: uuidv7(),
    };
    await send(app, body).expect(202);
    await send(app, body).expect(202);
    await app.get(EmailsService).drain();

    expect(await mailFor(body.recipientUserId)).toHaveLength(1);
    expect(await prisma.notification.count()).toBe(1);
  });

  it('answers 202 and marks the row FAILED when the mail server is unreachable', async () => {
    const app = await makeApp(await freeClosedPort());
    const sourceId = uuidv7();
    await send(app, {
      sourceId,
      template: 'password-changed',
      recipientUserId: uuidv7(),
    }).expect(202);
    await app.get(EmailsService).drain();

    const row = await prisma.notification.findUniqueOrThrow({
      where: { sourceEventId: sourceId },
    });
    expect(row.status).toBe('FAILED');
    expect(row.lastError).toBe('ESOCKET');
  });

  it('marks the row FAILED when the contact lookup returns 404', async () => {
    const app = await makeApp();
    const sourceId = uuidv7();
    await send(app, {
      sourceId,
      template: 'password-changed',
      recipientUserId: MISSING_USER,
    }).expect(202);
    await app.get(EmailsService).drain();

    const row = await prisma.notification.findUniqueOrThrow({
      where: { sourceEventId: sourceId },
    });
    expect(row).toMatchObject({
      status: 'FAILED',
      lastError: 'CONTACT_LOOKUP_404',
    });
  });

  it.each([
    ['an unknown template', { template: 'nope', data: {} }],
    ['verify-email without a link', { template: 'verify-email', data: {} }],
  ])('returns 422 for %s and stores nothing', async (_name, extra) => {
    const app = await makeApp();
    const res = await send(app, {
      sourceId: uuidv7(),
      recipientUserId: uuidv7(),
      ...extra,
    }).expect(422);
    expect(res.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(await prisma.notification.count()).toBe(0);
  });

  it.each(['operator-invitation', 'staff-invitation'] as const)(
    'sends %s to recipientEmail, storing and logging no address',
    async (template) => {
      const app = await makeApp();
      const sourceId = uuidv7();
      const recipientEmail = `${uuidv7()}@invitee.example.test`;
      const link = 'http://localhost:5174/accept-invitation?token=abc';
      await send(app, {
        sourceId,
        template,
        recipientEmail,
        data: {
          link,
          operatorName: 'Lion City Rentals',
          role:
            template === 'operator-invitation'
              ? 'OPERATOR_ADMIN'
              : 'OPERATOR_STAFF',
          expiresAt: '2026-12-03T10:00:00.000Z',
        },
      }).expect(202);
      await app.get(EmailsService).drain();

      const res = await fetch(`${MAILPIT_API}/messages`);
      const { messages } = (await res.json()) as { messages: MailpitSummary[] };
      const mine = messages.filter((m) =>
        m.To.some((t) => t.Address === recipientEmail),
      );
      expect(mine).toHaveLength(1);
      expect(mine[0]?.Subject).toBe(
        'You are invited to join Lion City Rentals on FleetOS',
      );
      const msg = (await (
        await fetch(`${MAILPIT_API}/message/${mine[0]?.ID}`)
      ).json()) as MailpitMessage;
      expect(msg.HTML).toContain(link);
      expect(msg.Text).toContain('72 hours');

      const row = await prisma.notification.findUniqueOrThrow({
        where: { sourceEventId: sourceId },
      });
      expect(row).toMatchObject({
        status: 'SENT',
        templateKey: template,
        recipientUserId: null,
      });
      expect(JSON.stringify(row)).not.toContain(recipientEmail);
    },
  );

  it('returns 422 for recipientEmail on a non-invitation template, and for both or neither recipient', async () => {
    const app = await makeApp();
    const invitation = {
      link: LINK,
      operatorName: 'Lion City Rentals',
      role: 'OPERATOR_STAFF',
      expiresAt: '2026-12-03T10:00:00.000Z',
    };
    const bodies = [
      { template: 'password-changed', recipientEmail: 'a@example.test' },
      {
        template: 'staff-invitation',
        recipientEmail: 'a@example.test',
        recipientUserId: uuidv7(),
        data: invitation,
      },
      { template: 'staff-invitation', data: invitation },
    ];
    for (const body of bodies) {
      await send(app, { sourceId: uuidv7(), ...body }).expect(422);
    }
    expect(await prisma.notification.count()).toBe(0);
  });

  it('reports ready when the database answers', async () => {
    const app = await makeApp();
    await request(app.getHttpServer())
      .get('/health/ready')
      .expect(200)
      .expect({ status: 'ok' });
  });
});
