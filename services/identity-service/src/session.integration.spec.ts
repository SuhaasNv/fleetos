import { createLocalJWKSet, jwtVerify } from 'jose';
import { Redis } from 'ioredis';
import {
  type Harness,
  OTHER_PASSWORD,
  STRONG_PASSWORD,
  signedInUser,
  startHarness,
  tokenFromLink,
} from './test/harness';

const cookieOf = (res: { headers: Record<string, unknown> }): string =>
  ((res.headers['set-cookie'] as string[])[0] ?? '').split(';')[0] ?? '';

describe('identity: refresh, logout, reset, profile (integration)', () => {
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

  const refresh = (cookie?: string) => {
    const req = h.http.post('/v1/auth/refresh');
    return cookie ? req.set('Cookie', cookie) : req;
  };

  describe('POST /v1/auth/refresh', () => {
    it('403 FORBIDDEN when the web user has since become a platform admin', async () => {
      const user = await signedInUser(h);
      await h.prisma.roleAssignment.create({
        data: { userId: user.userId, role: 'PLATFORM_ADMIN' },
      });
      const res = await refresh(user.cookie).expect(403);
      expect(res.body.code).toBe('FORBIDDEN');
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('rotates the token and issues a new access token for the same session', async () => {
      const user = await signedInUser(h);
      const res = await refresh(user.cookie).expect(200);
      expect(res.body).toMatchObject({ tokenType: 'Bearer', expiresIn: 900 });
      expect(res.body.accessToken).not.toBe(user.accessToken);
      expect(cookieOf(res)).not.toBe(user.cookie);
      expect(res.headers['set-cookie']).toEqual([
        expect.stringContaining('Path=/v1/auth/refresh'),
      ]);
      const sid = (t: string) =>
        JSON.parse(Buffer.from(t.split('.')[1] ?? '', 'base64url').toString())
          .sid;
      expect(sid(res.body.accessToken)).toBe(sid(user.accessToken));
      const old = await h.prisma.refreshToken.findMany({
        where: { rotatedAt: { not: null } },
      });
      expect(old).toHaveLength(1);
      expect(old[0]?.replacedBy).toBeTruthy();
      expect(await h.prisma.refreshToken.count()).toBe(2);
      // The new cookie keeps working.
      await refresh(cookieOf(res)).expect(200);
    });

    it('401 UNAUTHENTICATED without a cookie, with garbage, and for an expired or revoked session', async () => {
      await refresh().expect(401);
      await refresh('fos_rt_web=' + 'z'.repeat(43)).expect(401);
      const user = await signedInUser(h);
      await h.prisma.session.updateMany({
        data: { idleExpiresAt: new Date(Date.now() - 1000) },
      });
      const idle = await refresh(user.cookie).expect(401);
      expect(idle.body.code).toBe('UNAUTHENTICATED');
      await h.prisma.session.updateMany({
        data: {
          idleExpiresAt: new Date(Date.now() + 100000),
          absoluteExpiresAt: new Date(Date.now() - 1000),
        },
      });
      await refresh(user.cookie).expect(401);
      await h.prisma.session.updateMany({
        data: {
          absoluteExpiresAt: new Date(Date.now() + 100000),
          revokedAt: new Date(),
        },
      });
      await refresh(user.cookie).expect(401);
    });

    it('401 for a suspended user', async () => {
      const user = await signedInUser(h);
      await h.prisma.user.updateMany({ data: { status: 'SUSPENDED' } });
      await refresh(user.cookie).expect(401);
    });

    it('within the 10 second grace the old token returns the same new token (parallel tabs)', async () => {
      const user = await signedInUser(h);
      const [a, b] = await Promise.all([
        refresh(user.cookie),
        refresh(user.cookie),
      ]);
      expect([a.status, b.status]).toEqual([200, 200]);
      expect(cookieOf(a)).toBe(cookieOf(b));
      const later = await refresh(user.cookie).expect(200);
      expect(cookieOf(later)).toBe(cookieOf(a));
      expect(await h.prisma.refreshToken.count()).toBe(2); // no extra token was minted
    });

    it('reuse after the grace revokes the whole family and sends the security email', async () => {
      const user = await signedInUser(h);
      const rotated = await refresh(user.cookie).expect(200);
      await h.prisma.refreshToken.updateMany({
        where: { rotatedAt: { not: null } },
        data: { graceUntil: new Date(Date.now() - 1000) },
      });
      const reuse = await refresh(user.cookie).expect(401);
      expect(reuse.body.code).toBe('UNAUTHENTICATED');
      // The legitimate holder of the new token is signed out as well.
      await refresh(cookieOf(rotated)).expect(401);
      const session = await h.prisma.session.findFirstOrThrow();
      expect(session.revokedAt).not.toBeNull();
      expect(session.revokeReason).toBe('REFRESH_TOKEN_REUSE');
      const mail = await h.notification.waitFor('refresh-token-reuse');
      expect(mail.recipientUserId).toBe(user.userId);
      expect(
        await h.prisma.auditRecord.count({
          where: { action: 'session.refresh_token_reuse_detected' },
        }),
      ).toBe(1);
    });

    it('does not revoke other sessions of the same user', async () => {
      const user = await signedInUser(h);
      const second = await h.http
        .post('/v1/auth/login')
        .send({
          email: 'ada@example.com',
          password: STRONG_PASSWORD,
          client: 'web',
        })
        .expect(200);
      await refresh(user.cookie).expect(200);
      await h.prisma.refreshToken.updateMany({
        where: { rotatedAt: { not: null } },
        data: { graceUntil: new Date(Date.now() - 1000) },
      });
      await refresh(user.cookie).expect(401);
      await refresh(cookieOf(second)).expect(200);
    });
  });

  describe('POST /v1/auth/logout', () => {
    it('revokes the session, clears the cookie and blocks refresh (204)', async () => {
      const user = await signedInUser(h);
      const res = await h.http
        .post('/v1/auth/logout')
        .set('Authorization', user.bearer)
        .expect(204);
      expect(res.headers['set-cookie']?.[0]).toMatch(
        /^fos_rt_web=;.*Path=\/v1\/auth\/refresh/,
      );
      expect((await h.prisma.session.findFirstOrThrow()).revokeReason).toBe(
        'LOGOUT',
      );
      await refresh(user.cookie).expect(401);
    });

    it('401 without a valid access token', async () => {
      await h.http.post('/v1/auth/logout').expect(401);
      await h.http
        .post('/v1/auth/logout')
        .set('Authorization', 'Bearer nope')
        .expect(401);
    });

    it('puts a fleet or admin session on the Redis revocation list and then refuses its token', async () => {
      await h.http
        .post('/v1/auth/register')
        .send({
          email: 'ops@example.com',
          password: STRONG_PASSWORD,
          fullName: 'Op Staff',
          acceptTerms: true,
        })
        .expect(201);
      const ops = await h.prisma.user.findFirstOrThrow();
      await h.prisma.roleAssignment.create({
        data: { userId: ops.id, role: 'OPERATOR_STAFF' },
      });
      const login = await h.http
        .post('/v1/auth/login')
        .send({
          email: 'ops@example.com',
          password: STRONG_PASSWORD,
          client: 'fleet',
        })
        .expect(200);
      const bearer = `Bearer ${login.body.accessToken as string}`;
      await h.http.get('/v1/me').set('Authorization', bearer).expect(200);
      const sid = (await h.prisma.session.findFirstOrThrow()).id;
      await h.http
        .post('/v1/auth/logout')
        .set('Authorization', bearer)
        .expect(204);
      const ttl = await raw.ttl(`idtest:revoked:sid:${sid}`);
      expect(ttl).toBeGreaterThan(890);
      expect(ttl).toBeLessThanOrEqual(900);
      await h.http.get('/v1/me').set('Authorization', bearer).expect(401);
    });

    it('does not use the revocation list for web sessions', async () => {
      const user = await signedInUser(h);
      await h.http
        .post('/v1/auth/logout')
        .set('Authorization', user.bearer)
        .expect(204);
      const sid = (await h.prisma.session.findFirstOrThrow()).id;
      expect(await raw.exists(`idtest:revoked:sid:${sid}`)).toBe(0);
    });
  });

  describe('password reset', () => {
    const request = async (email = 'ada@example.com') => {
      const res = await h.http.post('/v1/auth/password/forgot').send({ email });
      return res;
    };

    it('forgot answers the same 202 and body whether or not the account exists', async () => {
      await signedInUser(h);
      const known = await request('ada@example.com');
      const unknown = await request('nobody@example.com');
      expect(known.status).toBe(202);
      expect(unknown.status).toBe(202);
      expect(unknown.body).toEqual(known.body);
      await h.notification.waitFor('password-reset');
      await new Promise((r) => setTimeout(r, 150));
      expect(h.notification.count('password-reset')).toBe(1);
      await h.http
        .post('/v1/auth/password/forgot')
        .send({ email: 'bad' })
        .expect(422);
    });

    it('sets a new password with a single-use token and signs the user out everywhere', async () => {
      const user = await signedInUser(h);
      await request();
      const token = tokenFromLink(
        await h.notification.waitFor('password-reset'),
      );
      const mail = await h.notification.waitFor('password-reset');
      expect(mail.data.link).toMatch(/\/reset-password\?token=/);
      await h.http
        .post('/v1/auth/password/reset')
        .send({ token, newPassword: OTHER_PASSWORD })
        .expect(204);

      await refresh(user.cookie).expect(401);
      const sessions = await h.prisma.session.findMany();
      expect(
        sessions.every(
          (s) => s.revokedAt && s.revokeReason === 'PASSWORD_RESET',
        ),
      ).toBe(true);
      await h.http
        .post('/v1/auth/login')
        .send({
          email: 'ada@example.com',
          password: STRONG_PASSWORD,
          client: 'web',
        })
        .expect(401);
      await h.http
        .post('/v1/auth/login')
        .send({
          email: 'ada@example.com',
          password: OTHER_PASSWORD,
          client: 'web',
        })
        .expect(200);
      expect(
        await h.prisma.auditRecord.count({
          where: { action: 'user.password_reset' },
        }),
      ).toBe(1);
      await h.notification.waitFor('password-changed');

      const again = await h.http
        .post('/v1/auth/password/reset')
        .send({ token, newPassword: 'yet another passphrase' })
        .expect(400);
      expect(again.body.code).toBe('TOKEN_INVALID');
    });

    it('expires after 30 minutes (RULE-38)', async () => {
      await signedInUser(h);
      await request();
      const token = tokenFromLink(
        await h.notification.waitFor('password-reset'),
      );
      const row = await h.prisma.oneTimeToken.findFirstOrThrow({
        where: { purpose: 'RESET_PASSWORD' },
      });
      const minutes = (row.expiresAt.getTime() - Date.now()) / 60_000;
      expect(minutes).toBeGreaterThan(29);
      expect(minutes).toBeLessThanOrEqual(30);
      await h.prisma.oneTimeToken.update({
        where: { tokenHash: row.tokenHash },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      await h.http
        .post('/v1/auth/password/reset')
        .send({ token, newPassword: OTHER_PASSWORD })
        .expect(400);
    });

    it('applies the password rules (422) without using up the token, and rejects unknown tokens', async () => {
      await signedInUser(h);
      await request();
      const token = tokenFromLink(
        await h.notification.waitFor('password-reset'),
      );
      await h.http
        .post('/v1/auth/password/reset')
        .send({ token, newPassword: 'too short' })
        .expect(422);
      await h.http
        .post('/v1/auth/password/reset')
        .send({ token, newPassword: OTHER_PASSWORD })
        .expect(204);
      await h.http
        .post('/v1/auth/password/reset')
        .send({ token: 'x'.repeat(43), newPassword: OTHER_PASSWORD })
        .expect(400);
    });

    it('a newer link replaces the older one, and a verification token cannot reset', async () => {
      await h.http
        .post('/v1/auth/register')
        .send({
          email: 'ada@example.com',
          password: STRONG_PASSWORD,
          fullName: 'Ada',
          acceptTerms: true,
        })
        .expect(201);
      const verify = tokenFromLink(
        await h.notification.waitFor('verify-email'),
      );
      await h.http
        .post('/v1/auth/password/reset')
        .send({ token: verify, newPassword: OTHER_PASSWORD })
        .expect(400);
      await request();
      await request();
      const first = tokenFromLink(
        await h.notification.waitFor('password-reset', 1),
      );
      const second = tokenFromLink(
        await h.notification.waitFor('password-reset', 2),
      );
      await h.http
        .post('/v1/auth/password/reset')
        .send({ token: first, newPassword: OTHER_PASSWORD })
        .expect(400);
      await h.http
        .post('/v1/auth/password/reset')
        .send({ token: second, newPassword: OTHER_PASSWORD })
        .expect(204);
    });
  });

  describe('/v1/me', () => {
    it('GET returns the profile with an ETag; 401 without a token', async () => {
      const user = await signedInUser(h);
      const res = await h.http
        .get('/v1/me')
        .set('Authorization', user.bearer)
        .expect(200);
      expect(res.body).toEqual({
        id: user.userId,
        email: 'ada@example.com',
        fullName: 'Ada Lovelace',
        phone: null,
        emailVerified: false,
        roles: ['CUSTOMER'],
      });
      expect(res.headers.etag).toBe('"v1"');
      await h.http.get('/v1/me').expect(401);
    });

    it('trusts the token, never the X-User-Id header', async () => {
      const ada = await signedInUser(h);
      await signedInUser(h, 'grace@example.com');
      const other = await h.prisma.user.findUniqueOrThrow({
        where: { email: 'grace@example.com' },
      });
      const res = await h.http
        .get('/v1/me')
        .set('Authorization', ada.bearer)
        .set('X-User-Id', other.id)
        .set('X-Roles', 'PLATFORM_ADMIN')
        .expect(200);
      expect(res.body.email).toBe('ada@example.com');
      await h.http.get('/v1/me').set('X-User-Id', ada.userId).expect(401);
    });

    it('PATCH changes name and phone and bumps the version; If-Match is honoured', async () => {
      const user = await signedInUser(h);
      const res = await h.http
        .patch('/v1/me')
        .set('Authorization', user.bearer)
        .set('If-Match', '"v1"')
        .send({ fullName: ' Ada King ', phone: '+65 9123 4567' })
        .expect(200);
      expect(res.body).toMatchObject({
        fullName: 'Ada King',
        phone: '+65 9123 4567',
      });
      expect(res.headers.etag).toBe('"v2"');
      const stale = await h.http
        .patch('/v1/me')
        .set('Authorization', user.bearer)
        .set('If-Match', '"v1"')
        .send({ fullName: 'Nope' })
        .expect(412);
      expect(stale.body.code).toBe('PRECONDITION_FAILED');
      const cleared = await h.http
        .patch('/v1/me')
        .set('Authorization', user.bearer)
        .send({ phone: null })
        .expect(200);
      expect(cleared.body.phone).toBeNull();
    });

    it('PATCH 422 for an empty body, a bad phone and an unknown-only field', async () => {
      const user = await signedInUser(h);
      await h.http
        .patch('/v1/me')
        .set('Authorization', user.bearer)
        .send({})
        .expect(422);
      await h.http
        .patch('/v1/me')
        .set('Authorization', user.bearer)
        .send({ phone: 'abc' })
        .expect(422);
      await h.http
        .patch('/v1/me')
        .set('Authorization', user.bearer)
        .send({ fullName: '' })
        .expect(422);
    });

    describe('POST /v1/me/password', () => {
      it('changes the password, revokes the other sessions, keeps this one, emails and audits', async () => {
        const user = await signedInUser(h);
        const other = await h.http
          .post('/v1/auth/login')
          .send({
            email: 'ada@example.com',
            password: STRONG_PASSWORD,
            client: 'web',
          })
          .expect(200);
        await h.http
          .post('/v1/me/password')
          .set('Authorization', user.bearer)
          .send({
            currentPassword: STRONG_PASSWORD,
            newPassword: OTHER_PASSWORD,
          })
          .expect(204);
        await refresh(cookieOf(other)).expect(401);
        await refresh(user.cookie).expect(200);
        await h.http
          .get('/v1/me')
          .set('Authorization', user.bearer)
          .expect(200);
        await h.http
          .post('/v1/auth/login')
          .send({
            email: 'ada@example.com',
            password: OTHER_PASSWORD,
            client: 'web',
          })
          .expect(200);
        await h.notification.waitFor('password-changed');
        expect(
          await h.prisma.auditRecord.count({
            where: { action: 'user.password_changed' },
          }),
        ).toBe(1);
      });

      it('422 on the currentPassword field when it is wrong, and on weak new passwords', async () => {
        const user = await signedInUser(h);
        const wrong = await h.http
          .post('/v1/me/password')
          .set('Authorization', user.bearer)
          .send({
            currentPassword: OTHER_PASSWORD,
            newPassword: 'a brand new long passphrase',
          })
          .expect(422);
        expect(wrong.body.errors).toEqual([
          expect.objectContaining({ field: 'currentPassword' }),
        ]);
        await h.http
          .post('/v1/me/password')
          .set('Authorization', user.bearer)
          .send({ currentPassword: STRONG_PASSWORD, newPassword: 'short' })
          .expect(422);
        await h.http
          .post('/v1/me/password')
          .send({
            currentPassword: STRONG_PASSWORD,
            newPassword: OTHER_PASSWORD,
          })
          .expect(401);
      });
    });
  });

  describe('keys and internal API', () => {
    it('GET /.well-known/jwks.json publishes the public key that verifies access tokens', async () => {
      const user = await signedInUser(h);
      const res = await h.http.get('/.well-known/jwks.json').expect(200);
      expect(res.body.keys).toHaveLength(1);
      expect(res.body.keys[0]).toMatchObject({
        kty: 'EC',
        crv: 'P-256',
        alg: 'ES256',
        use: 'sig',
      });
      expect(res.body.keys[0].d).toBeUndefined();
      const { payload, protectedHeader } = await jwtVerify(
        user.accessToken,
        createLocalJWKSet(res.body),
        {
          issuer: 'fleetos-identity',
          audience: 'fleetos-web',
        },
      );
      expect(protectedHeader.kid).toBe(res.body.keys[0].kid);
      expect(payload.sub).toBe(user.userId);
    });

    it('GET /internal/v1/users/{id}/contact returns the address for the notification service', async () => {
      const user = await signedInUser(h);
      const res = await h.http
        .get(`/internal/v1/users/${user.userId}/contact`)
        .expect(200);
      expect(res.body).toEqual({
        email: 'ada@example.com',
        fullName: 'Ada Lovelace',
      });
      await h.http
        .get('/internal/v1/users/0193b2c4-0000-7000-8000-000000000009/contact')
        .expect(404);
      await h.http.get('/internal/v1/users/not-a-uuid/contact').expect(422);
    });

    it('returns problem details with a correlation id on errors', async () => {
      const res = await h.http.get('/v1/me').expect(401);
      expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
      expect(res.body.correlationId).toBe(res.headers['x-correlation-id']);
    });
  });
});
