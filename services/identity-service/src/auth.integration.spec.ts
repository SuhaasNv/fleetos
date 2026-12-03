import argon2 from 'argon2';
import { hashToken } from './token.service';
import {
  type Harness,
  OTHER_PASSWORD,
  STRONG_PASSWORD,
  signedInUser,
  startHarness,
  tokenFromLink,
} from './test/harness';

const registerBody = {
  email: 'ada@example.com',
  password: STRONG_PASSWORD,
  fullName: 'Ada Lovelace',
  acceptTerms: true,
};

describe('identity: register, verify email, sign in, throttle (integration)', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await startHarness();
  });
  afterAll(async () => {
    await h.close();
  });
  beforeEach(async () => {
    await h.reset();
  });

  const login = (over: Record<string, unknown> = {}, ip = '203.0.113.5') =>
    h.http
      .post('/v1/auth/login')
      .set('X-Forwarded-For', ip)
      .send({
        email: 'ada@example.com',
        password: STRONG_PASSWORD,
        client: 'web',
        ...over,
      });

  describe('health', () => {
    it('is live and ready (database and Redis)', async () => {
      await h.http
        .get('/health')
        .expect(200, { status: 'ok', version: 'dev', commit: 'unknown' });
      await h.http.get('/health/ready').expect(200, { status: 'ok' });
    });
  });

  describe('POST /v1/auth/register', () => {
    it('creates a customer with an Argon2id hash, a verification email and an audit record', async () => {
      const res = await h.http
        .post('/v1/auth/register')
        .send({ ...registerBody, email: ' Ada@Example.com ' })
        .expect(201);
      expect(res.body).toEqual({
        id: expect.any(String),
        email: 'ada@example.com',
        fullName: 'Ada Lovelace',
        emailVerified: false,
      });
      expect(res.body.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/); // UUID v7

      const user = await h.prisma.user.findUniqueOrThrow({
        where: { id: res.body.id },
        include: { roles: true },
      });
      expect(user.passwordHash).toMatch(/^\$argon2id\$v=19\$m=\d+,t=\d+,p=1\$/);
      expect(
        await argon2.verify(user.passwordHash ?? '', STRONG_PASSWORD),
      ).toBe(true);
      expect(user.roles.map((r) => r.role)).toEqual(['CUSTOMER']);
      expect(user.emailVerifiedAt).toBeNull();

      const mail = await h.notification.waitFor('verify-email');
      expect(mail.recipientUserId).toBe(user.id);
      expect(mail.data.link).toMatch(
        /^http:\/\/localhost:5173\/verify-email\?token=/,
      );
      // Only the SHA-256 of the token is stored.
      const stored = await h.prisma.oneTimeToken.findMany();
      expect(stored).toHaveLength(1);
      expect(stored[0]?.tokenHash).toBe(hashToken(tokenFromLink(mail)));
      expect(stored[0]?.purpose).toBe('VERIFY_EMAIL');

      const audit = await h.prisma.auditRecord.findMany();
      expect(audit.map((a) => a.action)).toEqual(['user.registered']);
      expect(JSON.stringify(audit)).not.toContain(STRONG_PASSWORD);
    });

    it('409 EMAIL_TAKEN for a duplicate, whatever the letter case', async () => {
      await h.http.post('/v1/auth/register').send(registerBody).expect(201);
      const res = await h.http
        .post('/v1/auth/register')
        .send({ ...registerBody, email: 'ADA@example.com' })
        .expect(409);
      expect(res.body).toMatchObject({ code: 'EMAIL_TAKEN', status: 409 });
    });

    it.each([
      ['too short', { password: 'short-password' }, 'password'],
      ['too long', { password: 'a'.repeat(129) }, 'password'],
      ['common', { password: 'qazwsxedcrfvtgb' }, 'password'],
      ['terms not accepted', { acceptTerms: false }, 'acceptTerms'],
      ['bad email', { email: 'not-an-email' }, 'email'],
      ['empty name', { fullName: '  ' }, 'fullName'],
    ])(
      '422 VALIDATION_FAILED with a field error: %s',
      async (_name, change, field) => {
        const res = await h.http
          .post('/v1/auth/register')
          .send({ ...registerBody, ...change })
          .expect(422);
        expect(res.body.code).toBe('VALIDATION_FAILED');
        expect(
          res.body.errors.map((e: { field: string }) => e.field),
        ).toContain(field);
        expect(await h.prisma.user.count()).toBe(0);
      },
    );

    it('still succeeds when the notification service fails', async () => {
      h.notification.status = 500;
      await h.http.post('/v1/auth/register').send(registerBody).expect(201);
      await h.notification.waitFor('verify-email');
    });
  });

  describe('POST /v1/auth/verify-email', () => {
    const registered = async () => {
      await h.http.post('/v1/auth/register').send(registerBody).expect(201);
      return tokenFromLink(await h.notification.waitFor('verify-email'));
    };

    it('verifies the email once (204), then the token is used up', async () => {
      const token = await registered();
      await h.http.post('/v1/auth/verify-email').send({ token }).expect(204);
      const me = await login().expect(200);
      expect(me.body.user.emailVerified).toBe(true);
      const again = await h.http
        .post('/v1/auth/verify-email')
        .send({ token })
        .expect(400);
      expect(again.body).toMatchObject({ code: 'TOKEN_INVALID', status: 400 });
      const audit = await h.prisma.auditRecord.findMany({
        where: { action: 'user.email_verified' },
      });
      expect(audit).toHaveLength(1);
    });

    it('400 TOKEN_INVALID for an expired token (24 hours, RULE-37)', async () => {
      const token = await registered();
      await h.prisma.oneTimeToken.updateMany({
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      await h.http.post('/v1/auth/verify-email').send({ token }).expect(400);
      const user = await h.prisma.user.findFirstOrThrow();
      expect(user.emailVerifiedAt).toBeNull();
    });

    it('expires 24 hours after it is issued', async () => {
      await registered();
      const row = await h.prisma.oneTimeToken.findFirstOrThrow();
      const hours = (row.expiresAt.getTime() - Date.now()) / 3_600_000;
      expect(hours).toBeGreaterThan(23.9);
      expect(hours).toBeLessThan(24.1);
    });

    it('400 TOKEN_INVALID for an unknown token, and 422 for a missing one', async () => {
      await h.http
        .post('/v1/auth/verify-email')
        .send({ token: 'x'.repeat(43) })
        .expect(400);
      await h.http.post('/v1/auth/verify-email').send({}).expect(422);
    });

    it('does not accept a password-reset token', async () => {
      await registered();
      await h.http
        .post('/v1/auth/password/forgot')
        .send({ email: 'ada@example.com' })
        .expect(202);
      const reset = tokenFromLink(
        await h.notification.waitFor('password-reset'),
      );
      await h.http
        .post('/v1/auth/verify-email')
        .send({ token: reset })
        .expect(400);
    });
  });

  describe('POST /v1/auth/verify-email/resend', () => {
    it('needs a signed-in user', async () => {
      await h.http.post('/v1/auth/verify-email/resend').expect(401);
    });

    it('sends a new link, replacing the old one, at most 3 times per hour (429 with Retry-After)', async () => {
      const user = await signedInUser(h);
      const first = tokenFromLink(await h.notification.waitFor('verify-email'));
      for (let i = 2; i <= 4; i++) {
        await h.http
          .post('/v1/auth/verify-email/resend')
          .set('Authorization', user.bearer)
          .expect(202);
        await h.notification.waitFor('verify-email', i);
      }
      const limited = await h.http
        .post('/v1/auth/verify-email/resend')
        .set('Authorization', user.bearer)
        .expect(429);
      expect(limited.body.code).toBe('RATE_LIMITED');
      expect(Number(limited.headers['retry-after'])).toBeGreaterThan(3500);
      expect(h.notification.count('verify-email')).toBe(4);
      // The very first link no longer works; the newest does.
      await h.http
        .post('/v1/auth/verify-email')
        .send({ token: first })
        .expect(400);
      const latest = tokenFromLink(
        await h.notification.waitFor('verify-email', 4),
      );
      await h.http
        .post('/v1/auth/verify-email')
        .send({ token: latest })
        .expect(204);
    });

    it('sends nothing for an already verified user', async () => {
      const user = await signedInUser(h);
      const token = tokenFromLink(await h.notification.waitFor('verify-email'));
      await h.http.post('/v1/auth/verify-email').send({ token }).expect(204);
      await h.http
        .post('/v1/auth/verify-email/resend')
        .set('Authorization', user.bearer)
        .expect(202);
      await new Promise((r) => setTimeout(r, 150));
      expect(h.notification.count('verify-email')).toBe(1);
    });
  });

  describe('POST /v1/auth/login', () => {
    beforeEach(async () => {
      await h.http.post('/v1/auth/register').send(registerBody).expect(201);
    });

    it('signs an unverified customer in: access token, refresh cookie, user', async () => {
      const res = await login().expect(200);
      expect(res.body).toMatchObject({
        tokenType: 'Bearer',
        expiresIn: 900,
        user: {
          email: 'ada@example.com',
          fullName: 'Ada Lovelace',
          emailVerified: false,
          roles: ['CUSTOMER'],
        },
      });
      const [cookie] = res.headers['set-cookie'] as unknown as string[];
      expect(cookie).toMatch(/^fos_rt_web=[\w-]{43};/);
      for (const part of [
        'HttpOnly',
        'Secure',
        'SameSite=Strict',
        'Path=/v1/auth/refresh',
        'Max-Age=2592000',
      ]) {
        expect(cookie).toContain(part);
      }
      const claims = JSON.parse(
        Buffer.from(res.body.accessToken.split('.')[1], 'base64url').toString(),
      );
      expect(claims).toMatchObject({
        iss: 'fleetos-identity',
        aud: 'fleetos-web',
        sub: res.body.user.id,
        roles: ['CUSTOMER'],
      });
      const session = await h.prisma.session.findFirstOrThrow();
      expect(claims.sid).toBe(session.id);
      expect(session.audience).toBe('fleetos-web');
      expect(session.ipPrefix).toBe('203.0.113.0/24');
      // The refresh token is stored hashed.
      const stored = await h.prisma.refreshToken.findFirstOrThrow();
      expect(stored.tokenHash).toBe(
        hashToken(cookie?.split('=')[1]?.split(';')[0] ?? ''),
      );
    });

    it('401 INVALID_CREDENTIALS is identical for a wrong password and an unknown email', async () => {
      const wrong = await login({ password: OTHER_PASSWORD }).expect(401);
      const unknown = await login({ email: 'nobody@example.com' }).expect(401);
      const strip = (b: Record<string, unknown>) => ({
        ...b,
        correlationId: undefined,
      });
      expect(strip(unknown.body)).toEqual(strip(wrong.body));
      expect(wrong.body.code).toBe('INVALID_CREDENTIALS');
      expect(wrong.headers['set-cookie']).toBeUndefined();
    });

    it('spends similar time on a wrong password and an unknown email (dummy hash)', async () => {
      const time = async (email: string): Promise<number> => {
        const runs: number[] = [];
        for (let i = 0; i < 5; i++) {
          const start = process.hrtime.bigint();
          await login(
            { email, password: OTHER_PASSWORD },
            `198.51.100.${i + 1}`,
          ).expect(401);
          runs.push(Number(process.hrtime.bigint() - start) / 1e6);
        }
        return runs.sort((a, b) => a - b)[2] ?? 0;
      };
      const known = await time('ada@example.com');
      const unknown = await time('nobody@example.com');
      // Both do one Argon2 verification; without the dummy the unknown email would be near 0 ms.
      expect(unknown).toBeGreaterThan(known * 0.5);
      expect(unknown).toBeLessThan(known * 2);
    });

    it('403 FORBIDDEN when the roles do not allow the client (a customer asking for admin or fleet)', async () => {
      for (const client of ['admin', 'fleet']) {
        const res = await login({ client }).expect(403);
        expect(res.body.code).toBe('FORBIDDEN');
      }
      expect(await h.prisma.session.count()).toBe(0);
    });

    it('403 FORBIDDEN for a platform admin asking for web, while a customer and an operator admin get in', async () => {
      const user = await h.prisma.user.findFirstOrThrow();
      await login().expect(200);
      await h.prisma.roleAssignment.create({
        data: {
          userId: user.id,
          role: 'OPERATOR_ADMIN',
          operatorId: '0190f3e0-0000-7000-8000-000000000001',
        },
      });
      await login().expect(200);
      await h.prisma.roleAssignment.create({
        data: { userId: user.id, role: 'PLATFORM_ADMIN' },
      });
      const res = await login().expect(403);
      expect(res.body.code).toBe('FORBIDDEN');
      expect(res.body.title).toBe('This account cannot use this app');
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('a platform admin gets MFA_SETUP_REQUIRED instead of a session (the 8 hour admin cookie comes from mfa/verify)', async () => {
      const user = await h.prisma.user.findFirstOrThrow();
      await h.prisma.roleAssignment.create({
        data: { userId: user.id, role: 'PLATFORM_ADMIN' },
      });
      const res = await login({ client: 'admin' }).expect(401);
      expect(res.body.code).toBe('MFA_SETUP_REQUIRED');
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(await h.prisma.session.count()).toBe(0);
    });

    it('403 for a suspended user', async () => {
      await h.prisma.user.updateMany({ data: { status: 'SUSPENDED' } });
      await login().expect(403);
    });

    it('422 for a missing client', async () => {
      await login({ client: undefined }).expect(422);
    });

    it('upgrades an older password hash on a successful sign-in', async () => {
      const weak = await argon2.hash(STRONG_PASSWORD, {
        type: argon2.argon2id,
        memoryCost: 8192,
        timeCost: 1,
        parallelism: 1,
      });
      await h.prisma.user.updateMany({ data: { passwordHash: weak } });
      await login().expect(200);
      const user = await h.prisma.user.findFirstOrThrow();
      expect(user.passwordHash).not.toBe(weak);
      expect(user.passwordHash).toContain('m=19456,t=2,p=1');
      await login().expect(200);
    });

    it('never logs or stores the password', async () => {
      await login().expect(200);
      const rows = JSON.stringify(await h.prisma.auditRecord.findMany());
      expect(rows).not.toContain(STRONG_PASSWORD);
    });
  });

  describe('failed sign-in throttle (FR-IAM-011)', () => {
    beforeEach(async () => {
      await h.http.post('/v1/auth/register').send(registerBody).expect(201);
    });

    it('blocks the account from that IP after 10 failures: 429 SIGN_IN_BLOCKED, Retry-After, one email, audit', async () => {
      for (let i = 1; i <= 10; i++) {
        await login({ password: OTHER_PASSWORD }).expect(401);
      }
      const blocked = await login({ password: OTHER_PASSWORD }).expect(429);
      expect(blocked.body.code).toBe('SIGN_IN_BLOCKED');
      const retry = Number(blocked.headers['retry-after']);
      expect(retry).toBeGreaterThan(890);
      expect(retry).toBeLessThanOrEqual(900);
      // Even the right password is refused during the block, and no second email goes out.
      await login().expect(429);
      await login({ password: OTHER_PASSWORD }).expect(429);
      const mail = await h.notification.waitFor('sign-in-blocked');
      expect(mail.recipientUserId).toBe(
        (await h.prisma.user.findFirstOrThrow()).id,
      );
      // The notification service requires the end of the block (contract, sign-in-blocked).
      expect(Date.parse(mail.data.unblockAt ?? '')).toBeGreaterThan(Date.now());
      await new Promise((r) => setTimeout(r, 150));
      expect(h.notification.count('sign-in-blocked')).toBe(1);
      expect(
        await h.prisma.auditRecord.count({
          where: { action: 'user.sign_in_blocked' },
        }),
      ).toBe(1);
      // Another network is not blocked.
      await login({}, '198.51.100.77').expect(200);
    });

    it('a successful sign-in resets the counter', async () => {
      for (let i = 1; i <= 9; i++)
        await login({ password: OTHER_PASSWORD }).expect(401);
      await login().expect(200);
      for (let i = 1; i <= 9; i++)
        await login({ password: OTHER_PASSWORD }).expect(401);
      await login().expect(200);
    });

    it('limits failures per IP across accounts: 429 RATE_LIMITED at 50', async () => {
      for (let i = 0; i < 50; i++) {
        await login({ email: `nobody${i}@example.com` }, '192.0.2.9').expect(
          401,
        );
      }
      const limited = await login(
        { email: 'someone.else@example.com' },
        '192.0.2.9',
      ).expect(429);
      expect(limited.body.code).toBe('RATE_LIMITED');
      expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    });
  });
});
