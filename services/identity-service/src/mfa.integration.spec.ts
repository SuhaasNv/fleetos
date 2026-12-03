import { Redis } from 'ioredis';
import { createAdmin } from '../scripts/admin-create';
import { ACCOUNT_FAILURE_LIMIT } from './throttle.service';
import { base32, decrypt, hotp, stepOf } from './totp';
import {
  type Harness,
  STRONG_PASSWORD,
  setCookies,
  signedInUser,
  startHarness,
} from './test/harness';

const EMAIL = 'root@example.com';
const IP = '203.0.113.50';

const cookieOf = (res: { headers: Record<string, unknown> }): string =>
  (setCookies(res)[0] ?? '').split(';')[0] ?? '';
const claimsOf = (jwt: string): Record<string, unknown> =>
  JSON.parse(Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString());

describe('identity: admin MFA and admin sessions (integration)', () => {
  let h: Harness;
  let raw: Redis;
  beforeAll(async () => {
    h = await startHarness();
    raw = new Redis(process.env.REDIS_URL ?? '');
  });
  afterAll(async () => {
    await raw.quit();
    await h.close();
  });
  beforeEach(async () => {
    await h.reset();
  });

  /** A registered account promoted to platform admin with the same script `admin:create` runs. */
  async function registerAdmin(email = EMAIL): Promise<string> {
    await h.http
      .post('/v1/auth/register')
      .send({
        email,
        password: STRONG_PASSWORD,
        fullName: 'Priya Root',
        acceptTerms: true,
      })
      .expect(201);
    return createAdmin(h.prisma, { email, name: 'Priya Root' });
  }

  const adminLogin = (email = EMAIL, password = STRONG_PASSWORD) =>
    h.http
      .post('/v1/auth/login')
      .set('X-Forwarded-For', IP)
      .send({ email, password, client: 'admin' });

  const mfa = (step: 'setup' | 'confirm' | 'verify', body: object) =>
    h.http.post(`/v1/auth/mfa/${step}`).set('X-Forwarded-For', IP).send(body);

  /** The code an authenticator app would show now (`offset` steps away), read from the stored secret. */
  async function totp(userId: string, offset = 0): Promise<string> {
    const credential = await h.prisma.mfaCredential.findFirstOrThrow({
      where: { userId },
    });
    const secret = decrypt(
      Buffer.from(process.env.MFA_ENCRYPTION_KEY ?? '', 'base64'),
      Buffer.from(credential.secretEncrypted),
    );
    return hotp(secret, stepOf(Date.now()) + offset);
  }

  /** A well-formed code that is not valid in any step the server accepts. */
  async function wrongCode(userId: string): Promise<string> {
    const valid = await Promise.all([-1, 0, 1].map((o) => totp(userId, o)));
    return ['000000', '111111'].find((c) => !valid.includes(c)) ?? '222222';
  }

  /** Sign-in with no MFA yet, then setup and confirm. Returns the recovery codes. */
  async function enrol(userId: string, email = EMAIL): Promise<string[]> {
    const login = await adminLogin(email).expect(401);
    const { mfaToken } = login.body as { mfaToken: string };
    await mfa('setup', { mfaToken }).expect(200);
    const confirmed = await mfa('confirm', {
      mfaToken,
      code: await totp(userId),
    }).expect(200);
    return (confirmed.body as { recoveryCodes: string[] }).recoveryCodes;
  }

  /** Full admin sign-in with an authenticator code (each call is a new step). */
  async function signIn(userId: string, email = EMAIL) {
    await h.prisma.mfaCredential.updateMany({
      where: { userId },
      data: { lastUsedStep: null },
    });
    const login = await adminLogin(email).expect(401);
    expect(login.body.code).toBe('MFA_REQUIRED');
    return mfa('verify', {
      mfaToken: login.body.mfaToken,
      code: await totp(userId),
    }).expect(200);
  }

  describe('first sign-in: setup and confirm', () => {
    it('answers MFA_SETUP_REQUIRED with a token and creates no session', async () => {
      await registerAdmin();
      const res = await adminLogin().expect(401);
      expect(res.headers['content-type']).toContain('application/problem+json');
      expect(res.body).toMatchObject({
        status: 401,
        code: 'MFA_SETUP_REQUIRED',
        errors: [],
      });
      expect(res.body.mfaToken).toEqual(expect.any(String));
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(await h.prisma.session.count()).toBe(0);
      // Only a hash of the token is in Redis.
      const keys = await raw.keys('idtest:mfa-token:*');
      expect(keys).toHaveLength(1);
      expect(keys[0]).not.toContain(res.body.mfaToken);
      expect(await raw.ttl(keys[0] ?? '')).toBeGreaterThan(290);
    });

    it('a wrong password is still INVALID_CREDENTIALS and gets no token', async () => {
      await registerAdmin();
      const res = await adminLogin(EMAIL, 'not the password at all').expect(
        401,
      );
      expect(res.body.code).toBe('INVALID_CREDENTIALS');
      expect(res.body.mfaToken).toBeUndefined();
    });

    it('setup returns an otpauth URI and the secret, encrypted at rest', async () => {
      const userId = await registerAdmin();
      const { mfaToken } = (await adminLogin().expect(401)).body;
      const res = await mfa('setup', { mfaToken }).expect(200);
      const uri = new URL(res.body.otpauthUri);
      expect(uri.protocol).toBe('otpauth:');
      expect(uri.searchParams.get('secret')).toBe(res.body.secret);
      const stored = await h.prisma.mfaCredential.findFirstOrThrow({
        where: { userId },
      });
      expect(stored.confirmedAt).toBeNull();
      const secret = decrypt(
        Buffer.from(process.env.MFA_ENCRYPTION_KEY ?? '', 'base64'),
        Buffer.from(stored.secretEncrypted),
      );
      expect(base32(secret)).toBe(res.body.secret);
      expect(Buffer.from(stored.secretEncrypted).includes(secret)).toBe(false);
      // Asking again replaces the unconfirmed secret.
      const again = await mfa('setup', { mfaToken }).expect(200);
      expect(again.body.secret).not.toBe(res.body.secret);
      expect(await h.prisma.mfaCredential.count()).toBe(1);
    });

    it('confirm: a wrong code is refused and keeps the token; the right one returns 10 recovery codes once', async () => {
      const userId = await registerAdmin();
      const { mfaToken } = (await adminLogin().expect(401)).body;
      await mfa('confirm', { mfaToken, code: '123456' }).expect(409);
      await mfa('setup', { mfaToken }).expect(200);
      const bad = await mfa('confirm', {
        mfaToken,
        code: await wrongCode(userId),
      }).expect(401);
      expect(bad.body.code).toBe('INVALID_MFA_CODE');
      expect(
        await h.prisma.auditRecord.count({
          where: { action: 'user.mfa_failed' },
        }),
      ).toBe(1);

      const ok = await mfa('confirm', {
        mfaToken,
        code: await totp(userId),
      }).expect(200);
      const codes = ok.body.recoveryCodes as string[];
      expect(codes).toHaveLength(10);
      expect(new Set(codes).size).toBe(10);
      expect(codes[0]).toMatch(/^[A-Z2-7]{5}-[A-Z2-7]{5}$/);
      const hashes = await h.prisma.recoveryCode.findMany();
      expect(hashes).toHaveLength(10);
      expect(hashes.some((r) => codes.includes(r.codeHash))).toBe(false);
      expect(
        (await h.prisma.mfaCredential.findFirstOrThrow()).confirmedAt,
      ).not.toBeNull();
      expect(
        await h.prisma.auditRecord.count({
          where: { action: 'user.mfa_enrolled' },
        }),
      ).toBe(1);
      // The token is spent: the person signs in again.
      await mfa('confirm', { mfaToken, code: await totp(userId, 1) }).expect(
        401,
      );
      await mfa('setup', { mfaToken }).expect(401);
      expect((await adminLogin().expect(401)).body.code).toBe('MFA_REQUIRED');
    });
  });

  describe('sign-in with a code', () => {
    it('opens an admin session: response, fos_rt_admin cookie, admin audience and groups', async () => {
      const userId = await registerAdmin();
      await enrol(userId);
      const res = await signIn(userId);
      expect(res.body).toMatchObject({
        tokenType: 'Bearer',
        expiresIn: 900,
        user: { id: userId, roles: ['PLATFORM_ADMIN'] }, // promoted from a registered customer
      });
      const cookie = setCookies(res)[0] ?? '';
      expect(cookie).toMatch(/^fos_rt_admin=/);
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('Secure');
      expect(cookie).toContain('SameSite=Strict');
      expect(cookie).toContain('Path=/v1/auth/refresh');
      expect(cookie).toContain('Max-Age=28800');
      expect(claimsOf(res.body.accessToken)).toMatchObject({
        aud: 'fleetos-admin',
        sub: userId,
        roles: ['PLATFORM_ADMIN'],
        groups: ['SUPER_ADMIN'],
      });
      const session = await h.prisma.session.findFirstOrThrow();
      expect(session.audience).toBe('fleetos-admin');
      expect(session.idleExpiresAt.getTime() - Date.now()).toBeLessThanOrEqual(
        15 * 60_000,
      );
      expect(session.absoluteExpiresAt.getTime() - Date.now()).toBeGreaterThan(
        7.9 * 3_600_000,
      );
      expect(
        await h.prisma.auditRecord.count({
          where: { action: 'user.mfa_verified' },
        }),
      ).toBe(1);
      await h.http
        .get('/v1/me')
        .set('Authorization', `Bearer ${res.body.accessToken}`)
        .expect(200);
    });

    it('the mfaToken works once, and an unknown or expired one is refused', async () => {
      const userId = await registerAdmin();
      await enrol(userId);
      const { mfaToken } = (await adminLogin().expect(401)).body;
      await h.prisma.mfaCredential.updateMany({ data: { lastUsedStep: null } });
      await mfa('verify', { mfaToken, code: await totp(userId) }).expect(200);
      const replay = await mfa('verify', {
        mfaToken,
        code: await totp(userId, 1),
      }).expect(401);
      expect(replay.body.code).toBe('MFA_TOKEN_INVALID');

      const second = (await adminLogin().expect(401)).body.mfaToken;
      // Time passes: Redis drops the key.
      await raw.del(...(await raw.keys('idtest:mfa-token:*')));
      await mfa('verify', {
        mfaToken: second,
        code: await totp(userId, 1),
      }).expect(401);
      await mfa('verify', {
        mfaToken: 'x'.repeat(43),
        code: await totp(userId),
      }).expect(401);
    });

    it('accepts one step of clock drift and never the same step twice', async () => {
      const userId = await registerAdmin();
      await enrol(userId);
      await h.prisma.mfaCredential.updateMany({ data: { lastUsedStep: null } });
      const first = (await adminLogin().expect(401)).body.mfaToken;
      const code = await totp(userId, -1);
      await mfa('verify', { mfaToken: first, code }).expect(200);
      const second = (await adminLogin().expect(401)).body.mfaToken;
      const reused = await mfa('verify', { mfaToken: second, code }).expect(
        401,
      );
      expect(reused.body.code).toBe('INVALID_MFA_CODE');
      // The next step is fine.
      await mfa('verify', {
        mfaToken: second,
        code: await totp(userId, 1),
      }).expect(200);
    });

    it('needs exactly one of code and recoveryCode, and a 6-digit code', async () => {
      const userId = await registerAdmin();
      await enrol(userId);
      const { mfaToken } = (await adminLogin().expect(401)).body;
      await mfa('verify', { mfaToken }).expect(422);
      await mfa('verify', {
        mfaToken,
        code: '123456',
        recoveryCode: 'AAAAA-BBBBB',
      }).expect(422);
      await mfa('verify', { mfaToken, code: 'abcdef' }).expect(422);
    });

    it('a token for a user who is no longer an admin or active is refused', async () => {
      const userId = await registerAdmin();
      await enrol(userId);
      await h.prisma.mfaCredential.updateMany({ data: { lastUsedStep: null } });
      const { mfaToken } = (await adminLogin().expect(401)).body;
      await h.prisma.user.update({
        where: { id: userId },
        data: { status: 'SUSPENDED' },
      });
      await mfa('verify', { mfaToken, code: await totp(userId) }).expect(401);
      expect(await h.prisma.session.count()).toBe(0);
    });

    it('wrong codes count toward the sign-in throttle; at the limit it is 429 SIGN_IN_BLOCKED', async () => {
      const userId = await registerAdmin();
      await enrol(userId);
      await h.prisma.mfaCredential.updateMany({ data: { lastUsedStep: null } });
      const { mfaToken } = (await adminLogin().expect(401)).body;
      const bad = await wrongCode(userId);
      for (let i = 0; i < ACCOUNT_FAILURE_LIMIT; i++) {
        await mfa('verify', { mfaToken, code: bad }).expect(401);
      }
      expect(
        await h.prisma.auditRecord.count({
          where: { action: 'user.mfa_failed' },
        }),
      ).toBe(ACCOUNT_FAILURE_LIMIT);
      await h.notification.waitFor('sign-in-blocked');
      const blocked = await mfa('verify', {
        mfaToken,
        code: await totp(userId),
      }).expect(429);
      expect(blocked.body.code).toBe('SIGN_IN_BLOCKED');
      expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
      // The password step is blocked too, and a correct password cannot lift it.
      await adminLogin().expect(429);
      expect(await h.prisma.session.count()).toBe(0);
    });

    it('a correct password alone does not clear failed code attempts', async () => {
      const userId = await registerAdmin();
      await enrol(userId);
      const bad = await wrongCode(userId);
      for (let i = 0; i < ACCOUNT_FAILURE_LIMIT - 1; i++) {
        const { mfaToken } = (await adminLogin().expect(401)).body;
        await mfa('verify', { mfaToken, code: bad }).expect(401);
      }
      const { mfaToken } = (await adminLogin().expect(401)).body;
      await mfa('verify', { mfaToken, code: bad }).expect(401);
      await adminLogin().expect(429);
    });
  });

  describe('recovery codes', () => {
    it('work once, in any case and without the dash', async () => {
      const userId = await registerAdmin();
      const codes = await enrol(userId);
      const code = codes[0] ?? '';
      const login = (await adminLogin().expect(401)).body;
      const ok = await mfa('verify', {
        mfaToken: login.mfaToken,
        recoveryCode: code.toLowerCase().replace('-', ''),
      }).expect(200);
      expect(cookieOf(ok)).toMatch(/^fos_rt_admin=/);
      expect(
        await h.prisma.auditRecord.count({
          where: { action: 'user.recovery_code_used' },
        }),
      ).toBe(1);
      expect(
        await h.prisma.recoveryCode.count({ where: { usedAt: { not: null } } }),
      ).toBe(1);

      const again = (await adminLogin().expect(401)).body;
      const reused = await mfa('verify', {
        mfaToken: again.mfaToken,
        recoveryCode: code,
      }).expect(401);
      expect(reused.body.code).toBe('INVALID_MFA_CODE');
      // Another code still works.
      await mfa('verify', {
        mfaToken: again.mfaToken,
        recoveryCode: codes[1] ?? '',
      }).expect(200);
    });
  });

  describe('who may use the admin client', () => {
    it('a customer asking for client admin is 403, with no token', async () => {
      await h.http
        .post('/v1/auth/register')
        .send({
          email: 'ada@example.com',
          password: STRONG_PASSWORD,
          fullName: 'Ada',
          acceptTerms: true,
        })
        .expect(201);
      const res = await adminLogin('ada@example.com').expect(403);
      expect(res.body.code).toBe('FORBIDDEN');
      expect(res.body.mfaToken).toBeUndefined();
    });

    it('the web and fleet clients keep working for customers, with no MFA', async () => {
      const user = await signedInUser(h, 'bo@example.com');
      expect(claimsOf(user.accessToken)).toMatchObject({ aud: 'fleetos-web' });
    });
  });

  describe('admin session limits (FR-IAM-019)', () => {
    const sidOf = (jwt: string) => String(claimsOf(jwt).sid);

    it('refresh within 15 minutes rotates the cookie and keeps the session idle-limited to 15 minutes', async () => {
      const userId = await registerAdmin();
      await enrol(userId);
      const signed = await signIn(userId);
      const res = await h.http
        .post('/v1/auth/refresh')
        .set('Cookie', cookieOf(signed))
        .expect(200);
      expect(cookieOf(res)).toMatch(/^fos_rt_admin=/);
      expect(claimsOf(res.body.accessToken)).toMatchObject({
        aud: 'fleetos-admin',
        groups: ['SUPER_ADMIN'],
      });
      const session = await h.prisma.session.findFirstOrThrow();
      expect(session.idleExpiresAt.getTime() - Date.now()).toBeLessThanOrEqual(
        15 * 60_000,
      );
    });

    it('refresh after 15 idle minutes is 401 and the session goes on the revocation list', async () => {
      const userId = await registerAdmin();
      await enrol(userId);
      const signed = await signIn(userId);
      const sid = sidOf(signed.body.accessToken);
      await h.prisma.session.update({
        where: { id: sid },
        data: { idleExpiresAt: new Date(Date.now() - 1000) },
      });
      await h.http
        .post('/v1/auth/refresh')
        .set('Cookie', cookieOf(signed))
        .expect(401);
      expect(await raw.exists(`idtest:revoked:sid:${sid}`)).toBe(1);
      // The access token still in the browser stops working at once.
      await h.http
        .get('/v1/me')
        .set('Authorization', `Bearer ${signed.body.accessToken}`)
        .expect(401);
    });

    it('refresh after 8 hours is 401 whatever the activity', async () => {
      const userId = await registerAdmin();
      await enrol(userId);
      const signed = await signIn(userId);
      await h.prisma.session.updateMany({
        data: { absoluteExpiresAt: new Date(Date.now() - 1000) },
      });
      await h.http
        .post('/v1/auth/refresh')
        .set('Cookie', cookieOf(signed))
        .expect(401);
    });

    it('logout and "your sessions" revocation write the Redis revocation key', async () => {
      const userId = await registerAdmin();
      await enrol(userId);
      const first = await signIn(userId);
      const second = await signIn(userId);
      const bearer = (r: typeof first) => `Bearer ${r.body.accessToken}`;
      await h.http
        .delete(`/v1/me/sessions/${sidOf(first.body.accessToken)}`)
        .set('Authorization', bearer(second))
        .expect(204);
      expect(
        await raw.exists(`idtest:revoked:sid:${sidOf(first.body.accessToken)}`),
      ).toBe(1);
      await h.http
        .post('/v1/auth/logout')
        .set('Authorization', bearer(second))
        .expect(204);
      expect(
        await raw.exists(
          `idtest:revoked:sid:${sidOf(second.body.accessToken)}`,
        ),
      ).toBe(1);
    });
  });

  describe('admin:create', () => {
    it('creates a verified platform admin in SUPER_ADMIN with no password, and is idempotent', async () => {
      const input = { email: 'first@example.com', name: 'First Admin' };
      const id = await createAdmin(h.prisma, input);
      expect(id).toMatch(/^[0-9a-f-]{36}$/);
      expect(await createAdmin(h.prisma, input)).toBe(id);

      const user = await h.prisma.user.findUniqueOrThrow({
        where: { id },
        include: { roles: true, adminGroups: true },
      });
      expect(user.passwordHash).toBeNull();
      expect(user.emailVerifiedAt).not.toBeNull();
      expect(user.roles.map((r) => r.role)).toEqual(['PLATFORM_ADMIN']);
      expect(user.adminGroups.map((g) => g.adminGroup)).toEqual([
        'SUPER_ADMIN',
      ]);
      expect(await h.prisma.user.count()).toBe(1);
      expect(
        await h.prisma.auditRecord.count({
          where: { action: 'user.admin_created' },
        }),
      ).toBe(1);
      // Without a password nobody can sign in until they use "Forgot password".
      const res = await adminLogin(input.email).expect(401);
      expect(res.body.code).toBe('INVALID_CREDENTIALS');
    });

    it('promotes an existing account instead of creating a second one', async () => {
      await h.http
        .post('/v1/auth/register')
        .send({
          email: 'ada@example.com',
          password: STRONG_PASSWORD,
          fullName: 'Ada',
          acceptTerms: true,
        })
        .expect(201);
      const before = await h.prisma.user.findUniqueOrThrow({
        where: { email: 'ada@example.com' },
      });
      const id = await createAdmin(h.prisma, {
        email: 'ada@example.com',
        name: 'Ada',
      });
      expect(id).toBe(before.id);
      expect(await h.prisma.user.count()).toBe(1);
      // Promotion drops the customer role in the same step.
      const roles = await h.prisma.roleAssignment.findMany({
        where: { userId: id },
      });
      expect(roles.map((r) => r.role)).toEqual(['PLATFORM_ADMIN']);
      expect((await adminLogin('ada@example.com').expect(401)).body.code).toBe(
        'MFA_SETUP_REQUIRED',
      );
    });

    it('a re-run drops a customer role left on an admin promoted before the rule', async () => {
      const id = await createAdmin(h.prisma, {
        email: 'old@example.com',
        name: 'Old',
      });
      await h.prisma.roleAssignment.create({
        data: { userId: id, role: 'CUSTOMER' },
      });
      await createAdmin(h.prisma, { email: 'old@example.com', name: 'Old' });
      const roles = await h.prisma.roleAssignment.findMany({
        where: { userId: id },
      });
      expect(roles.map((r) => r.role)).toEqual(['PLATFORM_ADMIN']);
    });
  });
});
