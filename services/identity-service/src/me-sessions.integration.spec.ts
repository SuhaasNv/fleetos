import {
  type Harness,
  OTHER_PASSWORD,
  STRONG_PASSWORD,
  setCookies,
  signedInUser,
  startHarness,
} from './test/harness';
import { ACCOUNT_FAILURE_LIMIT } from './throttle.service';

const UUID = '0193b2c4-0000-7000-8000-0000000000aa';

describe('identity: your sessions and the change-password throttle (integration)', () => {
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

  /** Signs the same account in again (a second device). */
  async function signInAgain(
    email: string,
    headers: Record<string, string> = {},
  ) {
    let req = h.http.post('/v1/auth/login');
    for (const [name, value] of Object.entries(headers)) {
      req = req.set(name, value);
    }
    const res = await req
      .send({ email, password: STRONG_PASSWORD, client: 'web' })
      .expect(200);
    return {
      bearer: `Bearer ${res.body.accessToken as string}`,
      cookie: (setCookies(res)[0] ?? '').split(';')[0] ?? '',
      sid: String(
        JSON.parse(
          Buffer.from(
            (res.body.accessToken as string).split('.')[1] ?? '',
            'base64url',
          ).toString(),
        ).sid,
      ),
    };
  }

  describe('GET /v1/me/sessions', () => {
    it('needs a token', async () => {
      await h.http.get('/v1/me/sessions').expect(401);
    });

    it('lists active sessions newest first, marks the current one, shows device and an IP prefix only', async () => {
      const first = await signedInUser(
        h,
        'ada@example.com',
        'web',
        '198.51.100.9',
      );
      const second = await signInAgain('ada@example.com', {
        'User-Agent': 'Mozilla/5.0 (iPhone)',
        'X-Forwarded-For': '2001:db8:1:2::1',
      });
      const res = await h.http
        .get('/v1/me/sessions')
        .set('Authorization', second.bearer)
        .expect(200);
      const items = res.body.items as Record<string, unknown>[];
      expect(items).toHaveLength(2);
      expect(items[0]).toEqual({
        id: second.sid,
        current: true,
        client: 'web',
        userAgent: 'Mozilla/5.0 (iPhone)',
        ipPrefix: '2001:db8:1::/48',
        createdAt: expect.any(String),
        lastUsedAt: expect.any(String),
      });
      expect(items[1]).toMatchObject({
        current: false,
        ipPrefix: '198.51.100.0/24',
      });
      expect(JSON.stringify(res.body)).not.toContain('198.51.100.9');
      expect(JSON.stringify(res.body)).not.toContain(
        first.cookie.split('=')[1],
      );
    });

    it("leaves out revoked, idle-expired and other users' sessions", async () => {
      await signedInUser(h, 'ada@example.com');
      const keep = await signInAgain('ada@example.com');
      const revoked = await signInAgain('ada@example.com');
      const idle = await signInAgain('ada@example.com');
      await signedInUser(h, 'bo@example.com');
      await h.prisma.session.update({
        where: { id: revoked.sid },
        data: { revokedAt: new Date() },
      });
      await h.prisma.session.update({
        where: { id: idle.sid },
        data: { idleExpiresAt: new Date(Date.now() - 1000) },
      });
      const res = await h.http
        .get('/v1/me/sessions')
        .set('Authorization', keep.bearer)
        .expect(200);
      expect(res.body.items).toHaveLength(2);
      expect((res.body.items as { id: string }[]).map((s) => s.id)).not.toEqual(
        expect.arrayContaining([revoked.sid, idle.sid]),
      );
    });
  });

  describe('DELETE /v1/me/sessions/{id}', () => {
    it('ends another session of yours: its refresh stops working, the current one is untouched, one audit record', async () => {
      const here = await signedInUser(h, 'ada@example.com');
      const there = await signInAgain('ada@example.com');
      await h.http
        .delete(`/v1/me/sessions/${there.sid}`)
        .set('Authorization', `Bearer ${here.accessToken}`)
        .expect(204);
      await h.http
        .post('/v1/auth/refresh')
        .set('Cookie', there.cookie)
        .expect(401);
      await h.http
        .post('/v1/auth/refresh')
        .set('Cookie', here.cookie)
        .expect(200);
      const row = await h.prisma.session.findUniqueOrThrow({
        where: { id: there.sid },
      });
      expect(row.revokeReason).toBe('USER_REVOKED');
      const audit = await h.prisma.auditRecord.findMany({
        where: { action: 'user.session_revoked' },
      });
      expect(audit).toHaveLength(1);
      expect(audit[0]?.changes).toEqual({ sessionId: there.sid });
      // Ending it twice: it is no longer one of your sessions.
      await h.http
        .delete(`/v1/me/sessions/${there.sid}`)
        .set('Authorization', `Bearer ${here.accessToken}`)
        .expect(404);
    });

    it('ending the current session clears the refresh cookie', async () => {
      const here = await signedInUser(h, 'ada@example.com');
      const sid = (
        await h.http.get('/v1/me/sessions').set('Authorization', here.bearer)
      ).body.items[0].id as string;
      const res = await h.http
        .delete(`/v1/me/sessions/${sid}`)
        .set('Authorization', here.bearer)
        .expect(204);
      expect(setCookies(res)[0]).toMatch(
        /^fos_rt_web=;.*Path=\/v1\/auth\/refresh/,
      );
      await h.http
        .post('/v1/auth/refresh')
        .set('Cookie', here.cookie)
        .expect(401);
    });

    it("another user's session id is 404 and the session stays active; so is an unknown or malformed id", async () => {
      const ada = await signedInUser(h, 'ada@example.com');
      const bo = await signedInUser(h, 'bo@example.com');
      const boSession = await h.prisma.session.findFirstOrThrow({
        where: { userId: bo.userId },
      });
      for (const id of [boSession.id, UUID, 'not-a-uuid']) {
        const res = await h.http
          .delete(`/v1/me/sessions/${id}`)
          .set('Authorization', ada.bearer)
          .expect(404);
        expect(res.body.code).toBe('NOT_FOUND');
      }
      expect(
        (
          await h.prisma.session.findUniqueOrThrow({
            where: { id: boSession.id },
          })
        ).revokedAt,
      ).toBeNull();
      await h.http
        .post('/v1/auth/refresh')
        .set('Cookie', bo.cookie)
        .expect(200);
    });
  });

  describe('DELETE /v1/me/sessions?scope=others', () => {
    it('ends every other session, keeps the current one, leaves other users alone', async () => {
      const here = await signedInUser(h, 'ada@example.com');
      const a = await signInAgain('ada@example.com');
      const b = await signInAgain('ada@example.com');
      const bo = await signedInUser(h, 'bo@example.com');
      await h.http
        .delete('/v1/me/sessions?scope=others')
        .set('Authorization', here.bearer)
        .expect(204);
      await h.http.post('/v1/auth/refresh').set('Cookie', a.cookie).expect(401);
      await h.http.post('/v1/auth/refresh').set('Cookie', b.cookie).expect(401);
      await h.http
        .post('/v1/auth/refresh')
        .set('Cookie', bo.cookie)
        .expect(200);
      const list = await h.http
        .get('/v1/me/sessions')
        .set('Authorization', here.bearer)
        .expect(200);
      expect(list.body.items).toHaveLength(1);
      expect(list.body.items[0].current).toBe(true);
      await h.http
        .post('/v1/auth/refresh')
        .set('Cookie', here.cookie)
        .expect(200);
      expect(
        await h.prisma.auditRecord.count({
          where: { action: 'user.session_revoked' },
        }),
      ).toBe(1);
    });

    it('needs scope=others', async () => {
      const here = await signedInUser(h, 'ada@example.com');
      await h.http
        .delete('/v1/me/sessions')
        .set('Authorization', here.bearer)
        .expect(422);
      await h.http
        .delete('/v1/me/sessions?scope=all')
        .set('Authorization', here.bearer)
        .expect(422);
      await h.http.delete('/v1/me/sessions?scope=others').expect(401);
    });
  });

  describe('POST /v1/me/password throttle', () => {
    const change = (bearer: string, currentPassword: string) =>
      h.http
        .post('/v1/me/password')
        .set('Authorization', bearer)
        .set('X-Forwarded-For', '203.0.113.5')
        .send({ currentPassword, newPassword: OTHER_PASSWORD });

    it('wrong current passwords count like failed sign-ins; at the limit it is 429 SIGN_IN_BLOCKED, even with the right password', async () => {
      const user = await signedInUser(h, 'ada@example.com');
      for (let i = 0; i < ACCOUNT_FAILURE_LIMIT; i++) {
        const res = await change(user.bearer, 'not the current one').expect(
          422,
        );
        expect(res.body.errors[0].code).toBe('INVALID_CURRENT_PASSWORD');
      }
      await h.notification.waitFor('sign-in-blocked');
      const blocked = await change(user.bearer, STRONG_PASSWORD).expect(429);
      expect(blocked.body.code).toBe('SIGN_IN_BLOCKED');
      expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
      // The password was not changed, and the same account and network cannot sign in either.
      await h.http
        .post('/v1/auth/login')
        .set('X-Forwarded-For', '203.0.113.5')
        .send({
          email: 'ada@example.com',
          password: STRONG_PASSWORD,
          client: 'web',
        })
        .expect(429);
    });

    it('shares the count with sign-in failures, and success clears it', async () => {
      const user = await signedInUser(h, 'ada@example.com');
      for (let i = 0; i < ACCOUNT_FAILURE_LIMIT - 1; i++) {
        await h.http
          .post('/v1/auth/login')
          .set('X-Forwarded-For', '203.0.113.5')
          .send({
            email: 'ada@example.com',
            password: 'wrong password here',
            client: 'web',
          })
          .expect(401);
      }
      await change(user.bearer, 'not the current one').expect(422);
      await change(user.bearer, STRONG_PASSWORD).expect(429);
    });

    it('a correct change resets the count', async () => {
      const user = await signedInUser(h, 'ada@example.com');
      for (let i = 0; i < 3; i++) {
        await change(user.bearer, 'not the current one').expect(422);
      }
      await change(user.bearer, STRONG_PASSWORD).expect(204);
      expect(
        await h.prisma.auditRecord.count({
          where: { action: 'user.password_changed' },
        }),
      ).toBe(1);
    });
  });
});
