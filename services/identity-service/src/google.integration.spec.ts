import { createHash } from 'node:crypto';
import { type Server, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Redis } from 'ioredis';
import {
  type JWK,
  type CryptoKey,
  SignJWT,
  exportJWK,
  generateKeyPair,
} from 'jose';
import {
  type Harness,
  OTHER_PASSWORD,
  STRONG_PASSWORD,
  startHarness,
  tokenFromLink,
} from './test/harness';

const CLIENT_ID = 'test-client.apps.example';
const WEB = 'http://localhost:5173';

/** A stand-in for Google: the token endpoint and the signing keys. */
class FakeGoogle {
  idToken = '';
  tokenStatus = 200;
  readonly tokenRequests: URLSearchParams[] = [];
  private jwks: JWK[] = [];
  private keys: Record<string, CryptoKey> = {};
  private server: Server = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk: Buffer) => (body += chunk.toString()));
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      if (req.url === '/certs') {
        res.end(JSON.stringify({ keys: this.jwks }));
        return;
      }
      this.tokenRequests.push(new URLSearchParams(body));
      res.statusCode = this.tokenStatus;
      res.end(JSON.stringify({ id_token: this.idToken }));
    });
  });
  port = 0;

  async start(): Promise<void> {
    for (const [kid, alg] of [
      ['rsa', 'RS256'],
      ['ec', 'ES256'],
      ['rogue', 'RS256'],
    ] as const) {
      const pair = await generateKeyPair(alg);
      this.keys[kid] = pair.privateKey;
      // The "rogue" key is never published, so tokens signed with it must be rejected.
      if (kid !== 'rogue') {
        this.jwks.push({ ...(await exportJWK(pair.publicKey)), kid, alg });
      }
    }
    await new Promise<void>((r) => this.server.listen(0, '127.0.0.1', r));
    this.port = (this.server.address() as AddressInfo).port;
  }

  stop(): Promise<void> {
    this.server.closeAllConnections();
    return new Promise((r) => this.server.close(() => r()));
  }

  url(path: string): string {
    return `http://127.0.0.1:${this.port}${path}`;
  }

  sign(
    claims: Record<string, unknown>,
    opts: {
      kid?: 'rsa' | 'ec' | 'rogue';
      iss?: string;
      aud?: string;
      exp?: string;
    } = {},
  ): Promise<string> {
    const kid = opts.kid ?? 'rsa';
    return new SignJWT(claims)
      .setProtectedHeader({ alg: kid === 'ec' ? 'ES256' : 'RS256', kid })
      .setIssuer(opts.iss ?? 'https://accounts.google.com')
      .setAudience(opts.aud ?? CLIENT_ID)
      .setIssuedAt()
      .setExpirationTime(opts.exp ?? '5m')
      .sign(this.keys[kid] as CryptoKey);
  }
}

const cookieOf = (res: { headers: Record<string, unknown> }): string =>
  ((res.headers['set-cookie'] as string[] | undefined)?.[0] ?? '').split(
    ';',
  )[0] ?? '';

describe('identity: Google sign-in (integration)', () => {
  let h: Harness;
  let google: FakeGoogle;
  let raw: Redis;

  beforeAll(async () => {
    google = new FakeGoogle();
    await google.start();
    Object.assign(process.env, {
      GOOGLE_CLIENT_ID: CLIENT_ID,
      GOOGLE_CLIENT_SECRET: 'test-secret',
      GOOGLE_AUTH_URL: google.url('/auth'),
      GOOGLE_TOKEN_URL: google.url('/token'),
      GOOGLE_JWKS_URL: google.url('/certs'),
    });
    h = await startHarness();
    raw = new Redis(process.env.REDIS_URL ?? '');
  });
  afterAll(async () => {
    await raw.quit();
    await h.close();
    await google.stop();
  });
  beforeEach(async () => {
    await h.reset();
    google.tokenRequests.length = 0;
    google.tokenStatus = 200;
  });

  const start = () => h.http.get('/v1/auth/google/start?client=web');
  const callback = (query: string) =>
    h.http.get(`/v1/auth/google/callback?${query}`);

  /** Runs start, has "Google" sign `claims`, and calls back. */
  async function signInWith(
    claims: Record<string, unknown> = {},
    opts: Parameters<FakeGoogle['sign']>[1] = {},
    nonce?: string,
  ) {
    const res = await start().expect(302);
    const url = new URL(res.headers['location'] as string);
    google.idToken = await google.sign(
      {
        sub: 'g-1',
        email: 'ada@example.com',
        email_verified: true,
        name: 'Ada Lovelace',
        nonce: nonce ?? url.searchParams.get('nonce'),
        ...claims,
      },
      opts,
    );
    const state = url.searchParams.get('state') ?? '';
    return { state, res: await callback(`code=abc&state=${state}`) };
  }

  const failedWith = (
    res: { headers: Record<string, unknown> },
    code: string,
  ) => {
    expect(res.headers['location']).toBe(`${WEB}/sign-in?error=${code}`);
    expect(res.headers['set-cookie']).toBeUndefined();
  };

  async function registeredUser() {
    await h.http
      .post('/v1/auth/register')
      .send({
        email: 'ada@example.com',
        password: STRONG_PASSWORD,
        fullName: 'Ada Password',
        acceptTerms: true,
      })
      .expect(201);
    return h.prisma.user.findUniqueOrThrow({
      where: { email: 'ada@example.com' },
    });
  }
  const login = () =>
    h.http.post('/v1/auth/login').send({
      email: 'ada@example.com',
      password: STRONG_PASSWORD,
      client: 'web',
    });

  describe('GET /v1/auth/providers', () => {
    it('says Google is on when it is configured', async () => {
      await h.http.get('/v1/auth/providers').expect(200, { google: true });
    });
  });

  describe('GET /v1/auth/google/start', () => {
    it('redirects to Google with PKCE, state and nonce, and stores them for 10 minutes', async () => {
      const res = await start().expect(302);
      const url = new URL(res.headers['location'] as string);
      expect(url.origin + url.pathname).toBe(google.url('/auth'));
      const q = url.searchParams;
      expect(q.get('response_type')).toBe('code');
      expect(q.get('client_id')).toBe(CLIENT_ID);
      expect(q.get('redirect_uri')).toBe(
        'http://localhost:5173/v1/auth/google/callback',
      );
      expect(q.get('scope')).toBe('openid email profile');
      expect(q.get('code_challenge_method')).toBe('S256');
      expect(q.get('prompt')).toBe('select_account');
      expect(q.get('state')).toMatch(/^[\w-]{43}$/);
      expect(q.get('nonce')).toMatch(/^[\w-]{43}$/);

      const key = `idtest:google-state:${q.get('state')}`;
      const stored = JSON.parse((await raw.get(key)) ?? 'null');
      expect(stored).toMatchObject({
        nonce: q.get('nonce'),
        client: 'web',
        createdAt: expect.any(Number),
      });
      expect(
        createHash('sha256').update(stored.verifier).digest('base64url'),
      ).toBe(q.get('code_challenge'));
      expect(await raw.ttl(key)).toBeGreaterThan(590);
    });

    it('400 for any client but web', async () => {
      await h.http.get('/v1/auth/google/start?client=admin').expect(400);
      await h.http.get('/v1/auth/google/start').expect(400);
    });
  });

  describe('GET /v1/auth/google/callback', () => {
    it('creates a verified customer without a password, sets the cookie and redirects to the web app', async () => {
      const { res } = await signInWith();
      expect(res.status).toBe(302);
      expect(res.headers['location']).toBe(`${WEB}/auth/callback`);
      const cookie = (res.headers['set-cookie'] as unknown as string[])[0];
      expect(cookie).toMatch(/^fos_rt_web=/);
      expect(cookie).toContain('Path=/v1/auth/refresh');
      expect(cookie).toContain('HttpOnly');

      const user = await h.prisma.user.findUniqueOrThrow({
        where: { email: 'ada@example.com' },
        include: { roles: true, identities: true },
      });
      expect(user.passwordHash).toBeNull();
      expect(user.emailVerifiedAt).not.toBeNull();
      expect(user.fullName).toBe('Ada Lovelace');
      expect(user.roles.map((r) => r.role)).toEqual(['CUSTOMER']);
      expect(user.identities).toMatchObject([
        { provider: 'google', subject: 'g-1', emailAtLink: 'ada@example.com' },
      ]);
      const audit = await h.prisma.auditRecord.findMany({
        where: { resourceId: user.id },
      });
      expect(audit.map((a) => a.action)).toEqual(['user.created_via_google']);

      // The cookie is a normal session: refresh gives an access token.
      const refreshed = await h.http
        .post('/v1/auth/refresh')
        .set('Cookie', cookieOf(res))
        .expect(200);
      expect(refreshed.body.user).toMatchObject({
        email: 'ada@example.com',
        emailVerified: true,
        roles: ['CUSTOMER'],
      });
      expect(await h.prisma.session.count()).toBe(1);
    });

    it('sends the code, secret and PKCE verifier to Google', async () => {
      const { state } = await signInWith();
      const body = google.tokenRequests[0];
      expect(body?.get('grant_type')).toBe('authorization_code');
      expect(body?.get('code')).toBe('abc');
      expect(body?.get('client_secret')).toBe('test-secret');
      expect(body?.get('code_verifier')).toMatch(/^[\w-]{43}$/);
      expect(state).not.toBe('');
    });

    it('signs the same person in again without creating another account', async () => {
      await signInWith();
      const second = await signInWith({ email: 'renamed@example.com' });
      expect(second.res.headers['location']).toBe(`${WEB}/auth/callback`);
      expect(await h.prisma.user.count()).toBe(1);
      expect(await h.prisma.userIdentity.count()).toBe(1);
      expect(await h.prisma.session.count()).toBe(2);
      const actions = (await h.prisma.auditRecord.findMany()).map(
        (a) => a.action,
      );
      expect(actions.sort()).toEqual([
        'user.created_via_google',
        'user.google_sign_in',
      ]);
    });

    it('accepts an ES256 ID token', async () => {
      const { res } = await signInWith({}, { kid: 'ec' });
      expect(res.headers['location']).toBe(`${WEB}/auth/callback`);
    });

    it('links to an existing verified account and keeps its password', async () => {
      const existing = await registeredUser();
      await h.prisma.user.update({
        where: { id: existing.id },
        data: { emailVerifiedAt: new Date() },
      });
      const { res } = await signInWith({ email: 'Ada@Example.com' });
      expect(res.headers['location']).toBe(`${WEB}/auth/callback`);
      const after = await h.prisma.user.findUniqueOrThrow({
        where: { id: existing.id },
      });
      expect(after.passwordHash).toBe(existing.passwordHash);
      expect(await h.prisma.user.count()).toBe(1);
      expect(
        await h.prisma.userIdentity.count({ where: { userId: existing.id } }),
      ).toBe(1);
      await login().expect(200);
      const audit = await h.prisma.auditRecord.findMany({
        where: { action: 'user.google_linked' },
      });
      expect(audit).toHaveLength(1);
    });

    it('linking to an unverified account removes its password and revokes its sessions (pre-registration takeover)', async () => {
      const existing = await registeredUser();
      const attackerSession = await login().expect(200);
      const attackerCookie = cookieOf(attackerSession);
      await h.http
        .post('/v1/auth/refresh')
        .set('Cookie', attackerCookie)
        .expect(200);

      const { res } = await signInWith();
      expect(res.headers['location']).toBe(`${WEB}/auth/callback`);

      const after = await h.prisma.user.findUniqueOrThrow({
        where: { id: existing.id },
      });
      expect(after.passwordHash).toBeNull();
      expect(after.emailVerifiedAt).not.toBeNull();
      expect(after.version).toBe(existing.version + 1);
      // Only the Google session is alive.
      const live = await h.prisma.session.findMany({
        where: { revokedAt: null },
      });
      expect(live).toHaveLength(1);
      const revoked = await h.prisma.session.findMany({
        where: { revokedAt: { not: null } },
      });
      expect(revoked.map((s) => s.revokeReason)).toEqual(['GOOGLE_LINKED']);
      await h.http
        .post('/v1/auth/refresh')
        .set('Cookie', attackerCookie)
        .expect(401);
      await login().expect(401);
      const linked = await h.prisma.auditRecord.findFirstOrThrow({
        where: { action: 'user.google_linked' },
      });
      expect(linked.changes).toEqual({ passwordRemoved: true });
    });

    it.each([
      ['a wrong nonce', {}, {}, 'wrong-nonce', 'GOOGLE_FAILED'],
      [
        'a wrong audience',
        {},
        { aud: 'someone-else' },
        undefined,
        'GOOGLE_FAILED',
      ],
      [
        'a wrong issuer',
        {},
        { iss: 'https://evil.example' },
        undefined,
        'GOOGLE_FAILED',
      ],
      ['an expired token', {}, { exp: '-1m' }, undefined, 'GOOGLE_FAILED'],
      [
        'a token signed with an unknown key',
        {},
        { kid: 'rogue' },
        undefined,
        'GOOGLE_FAILED',
      ],
      [
        'an unverified Google email',
        { email_verified: false },
        {},
        undefined,
        'GOOGLE_EMAIL_UNVERIFIED',
      ],
    ] as const)(
      'redirects with an error and creates nothing for %s',
      async (_name, claims, opts, nonce, code) => {
        const { res } = await signInWith({ ...claims }, { ...opts }, nonce);
        expect(res.status).toBe(302);
        failedWith(res, code);
        expect(await h.prisma.user.count()).toBe(0);
        expect(await h.prisma.session.count()).toBe(0);
      },
    );

    it('fails when Google rejects the code', async () => {
      google.tokenStatus = 400;
      const { res } = await signInWith();
      failedWith(res, 'GOOGLE_FAILED');
    });

    it('accepts a state only once', async () => {
      const { state, res } = await signInWith();
      expect(res.headers['location']).toBe(`${WEB}/auth/callback`);
      failedWith(await callback(`code=abc&state=${state}`), 'GOOGLE_FAILED');
      expect(await h.prisma.session.count()).toBe(1);
    });

    it('fails for an unknown state and for a missing one', async () => {
      failedWith(await callback('code=abc&state=nope'), 'GOOGLE_FAILED');
      failedWith(await callback('code=abc'), 'GOOGLE_FAILED');
      expect(google.tokenRequests).toHaveLength(0);
    });

    it('fails when Google reports an error, and spends the state', async () => {
      const url = new URL(
        (await start().expect(302)).headers['location'] as string,
      );
      const state = url.searchParams.get('state') ?? '';
      failedWith(
        await callback(`error=access_denied&state=${state}`),
        'GOOGLE_FAILED',
      );
      expect(await raw.get(`idtest:google-state:${state}`)).toBeNull();
      expect(google.tokenRequests).toHaveLength(0);
    });

    it('redirects with ACCOUNT_SUSPENDED for a suspended user', async () => {
      await signInWith();
      await h.prisma.user.updateMany({ data: { status: 'SUSPENDED' } });
      const { res } = await signInWith();
      failedWith(res, 'ACCOUNT_SUSPENDED');
      expect(await h.prisma.session.count()).toBe(1);
    });

    it('redirects with FORBIDDEN for a platform admin, without linking or a session', async () => {
      const existing = await registeredUser();
      await h.prisma.user.update({
        where: { id: existing.id },
        data: { emailVerifiedAt: new Date() },
      });
      await h.prisma.roleAssignment.create({
        data: { userId: existing.id, role: 'PLATFORM_ADMIN' },
      });
      const { res } = await signInWith();
      failedWith(res, 'FORBIDDEN');
      expect(await h.prisma.userIdentity.count()).toBe(0);
      expect(await h.prisma.session.count()).toBe(0);
    });

    it('does not link into a suspended account', async () => {
      const existing = await registeredUser();
      await h.prisma.user.update({
        where: { id: existing.id },
        data: { status: 'SUSPENDED' },
      });
      const { res } = await signInWith();
      failedWith(res, 'ACCOUNT_SUSPENDED');
      expect(await h.prisma.userIdentity.count()).toBe(0);
    });
  });

  describe('accounts without a password', () => {
    it('reject password sign-in with the usual 401', async () => {
      await signInWith();
      const res = await login().expect(401);
      expect(res.body.code).toBe('INVALID_CREDENTIALS');
    });

    it('cannot change a password they do not have (422 on currentPassword)', async () => {
      const { res } = await signInWith();
      const refreshed = await h.http
        .post('/v1/auth/refresh')
        .set('Cookie', cookieOf(res))
        .expect(200);
      const changed = await h.http
        .post('/v1/me/password')
        .set('Authorization', `Bearer ${refreshed.body.accessToken}`)
        .send({ currentPassword: 'whatever', newPassword: OTHER_PASSWORD })
        .expect(422);
      expect(changed.body.errors).toEqual([
        {
          field: 'currentPassword',
          code: 'NO_PASSWORD',
          message: 'This account has no password yet; use Forgot password.',
        },
      ]);
    });

    it('can set one through Forgot password', async () => {
      await signInWith();
      await h.http
        .post('/v1/auth/password/forgot')
        .send({ email: 'ada@example.com' })
        .expect(202);
      const mail = await h.notification.waitFor('password-reset');
      await h.http
        .post('/v1/auth/password/reset')
        .send({ token: tokenFromLink(mail), newPassword: OTHER_PASSWORD })
        .expect(204);
      await h.http
        .post('/v1/auth/login')
        .send({
          email: 'ada@example.com',
          password: OTHER_PASSWORD,
          client: 'web',
        })
        .expect(200);
    });
  });
});

describe('identity: Google sign-in not configured (integration)', () => {
  let h: Harness;
  beforeAll(async () => {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    h = await startHarness();
  });
  afterAll(async () => {
    await h.close();
  });

  it('reports google: false, and the start route is a 404 problem', async () => {
    await h.http.get('/v1/auth/providers').expect(200, { google: false });
    const res = await h.http
      .get('/v1/auth/google/start?client=web')
      .expect(404);
    expect(res.body.code).toBe('NOT_FOUND');
  });

  it('is also off with an empty client ID or only one half set', async () => {
    await h.close();
    process.env.GOOGLE_CLIENT_ID = '';
    process.env.GOOGLE_CLIENT_SECRET = 'x';
    h = await startHarness();
    await h.http.get('/v1/auth/providers').expect(200, { google: false });
  });
});
