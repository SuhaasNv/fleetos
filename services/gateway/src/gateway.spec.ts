import { randomUUID } from 'node:crypto';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import {
  exportJWK,
  generateKeyPair,
  type JWK,
  SignJWT,
  type KeyLike,
} from 'jose';
import request from 'supertest';
import { AppModule } from './app.module';
import { ROUTES } from './routes';

interface Call {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  body: Buffer;
}

const RUN = `gwtest:${randomUUID()}`;
const calls: Call[] = [];
let mode: 'normal' | 'slow' = 'normal';
let upstream: Server;
let upstreamUrl: string;
let signingKey: KeyLike;
let otherKey: KeyLike;
let jwk: JWK;
let redis: Redis;
const apps: INestApplication[] = [];
let appCount = 0;

async function closedPort(): Promise<number> {
  const s = createServer().listen(0, '127.0.0.1');
  await new Promise((r) => s.once('listening', r));
  const { port } = s.address() as AddressInfo;
  await new Promise((r) => s.close(r));
  return port;
}

async function makeApp(
  env: Record<string, string> = {},
): Promise<{ app: INestApplication; prefix: string }> {
  const prefix = `${RUN}:${appCount++}:`;
  Object.assign(process.env, {
    IDENTITY_URL: upstreamUrl,
    REDIS_URL: 'redis://127.0.0.1:6379',
    REDIS_KEY_PREFIX: prefix,
    UPSTREAM_TIMEOUT_MS: '5000',
    RATE_LIMIT_DEFAULT_PER_MINUTE: '300',
    ...env,
  });
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication({ bodyParser: false });
  await app.init();
  apps.push(app);
  return { app, prefix };
}

function token(
  claims: { aud?: string; iss?: string; exp?: string | number; sid?: string },
  key: KeyLike = signingKey,
): Promise<string> {
  return new SignJWT({ roles: ['customer', 'admin'], sid: claims.sid ?? 's-1' })
    .setProtectedHeader({ alg: 'ES256', kid: 'k1' })
    .setSubject('user-1')
    .setIssuer(claims.iss ?? 'fleetos-identity')
    .setAudience(claims.aud ?? 'fleetos-web')
    .setIssuedAt()
    .setExpirationTime(claims.exp ?? '5m')
    .sign(key);
}

const last = (): Call => {
  const call = calls[calls.length - 1];
  if (call === undefined) throw new Error('upstream was not called');
  return call;
};

beforeAll(async () => {
  otherKey = (await generateKeyPair('ES256')).privateKey;
  const pair = await generateKeyPair('ES256');
  signingKey = pair.privateKey;
  jwk = {
    ...(await exportJWK(pair.publicKey)),
    kid: 'k1',
    alg: 'ES256',
    use: 'sig',
  };

  upstream = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      if (req.url === '/.well-known/jwks.json') {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ keys: [jwk] }));
        return;
      }
      calls.push({
        method: req.method ?? '',
        url: req.url ?? '',
        headers: req.headers,
        body: Buffer.concat(chunks),
      });
      if (mode === 'slow') return; // never answers
      res.setHeader('content-type', 'application/json');
      res.setHeader('x-upstream', 'yes');
      if (req.url?.startsWith('/v1/auth/google/callback')) {
        res.statusCode = 302;
        res.setHeader('location', 'http://localhost:5173/auth/callback');
        res.setHeader(
          'set-cookie',
          'fos_rt_web=g; HttpOnly; Path=/v1/auth/refresh',
        );
        res.end();
        return;
      }
      if (req.url?.split('?')[0] === '/v1/auth/login') {
        res.setHeader('set-cookie', [
          'fos_rt_web=abc; HttpOnly; Path=/v1/auth/refresh',
          'other=1; Path=/',
        ]);
        res.statusCode = 201;
      }
      res.end('{"ok":true}');
    });
  });
  await new Promise<void>((r) => upstream.listen(0, '127.0.0.1', r));
  upstreamUrl = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
  redis = new Redis('redis://127.0.0.1:6379');
  ROUTES.push({
    methods: ['GET'],
    path: '/v1/fleet/ping',
    upstream: 'identity',
    auth: true,
  });
});

afterAll(async () => {
  ROUTES.pop();
  await Promise.all(apps.map((a) => a.close()));
  upstream.closeAllConnections();
  await new Promise((r) => upstream.close(r));
  const keys = await redis.keys(`${RUN}:*`);
  if (keys.length > 0) await redis.del(...keys);
  redis.disconnect();
});

beforeEach(() => {
  calls.length = 0;
  mode = 'normal';
});

describe('routing', () => {
  let app: INestApplication;
  beforeAll(async () => {
    ({ app } = await makeApp());
  });

  it.each([
    ['GET', '/nope'],
    ['GET', '/internal/v1/users/1/contact'],
    ['POST', '/internal/x'],
    ['GET', '/.well-known/jwks.json'],
    ['GET', '/v1/auth/login'],
    ['POST', '/v1/auth/mfa/../../internal/x'],
    ['POST', '/v1/auth/mfa/%2e%2e/x'],
  ])('%s %s is a 404 problem and never reaches upstream', async (m, path) => {
    const client = request(app.getHttpServer());
    const res = await (m === 'GET' ? client.get(path) : client.post(path)).set(
      'authorization',
      `Bearer ${await token({})}`,
    );
    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.body).toMatchObject({ code: 'NOT_FOUND', status: 404 });
    expect(calls).toHaveLength(0);
  });

  it.each(['/v1/auth/providers', '/v1/auth/google/start?client=web'])(
    'GET %s is public and reaches identity',
    async (path) => {
      const res = await request(app.getHttpServer()).get(path).expect(200);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(last()).toMatchObject({ method: 'GET', url: path });
      expect(last().headers['x-user-id']).toBeUndefined();
    },
  );

  it.each(['setup', 'confirm', 'verify'])(
    'POST /v1/auth/mfa/%s is public (the mfaToken is the credential) and reaches identity',
    async (step) => {
      await request(app.getHttpServer())
        .post(`/v1/auth/mfa/${step}`)
        .send({ mfaToken: 'x' })
        .expect(200);
      expect(last()).toMatchObject({
        method: 'POST',
        url: `/v1/auth/mfa/${step}`,
      });
      expect(last().headers['x-user-id']).toBeUndefined();
    },
  );

  it.each([
    '/v1/me/sessions',
    '/v1/me/sessions?scope=others',
    '/v1/me/sessions/0193b2c4-0000-7000-8000-000000000002',
  ])(
    'DELETE %s needs a token and reaches identity with its query',
    async (path) => {
      const client = request(app.getHttpServer());
      await client.delete(path).expect(401);
      expect(calls).toHaveLength(0);
      await client
        .delete(path)
        .set('authorization', `Bearer ${await token({})}`)
        .expect(200);
      expect(last()).toMatchObject({ method: 'DELETE', url: path });
      expect(last().headers['x-user-id']).toBe('user-1');
    },
  );

  it('passes the Google callback 302, Location and Set-Cookie through unchanged', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/auth/google/callback?code=c&state=s')
      .redirects(0);
    expect(res.status).toBe(302);
    expect(res.headers['location']).toBe('http://localhost:5173/auth/callback');
    expect(res.headers['set-cookie']).toEqual([
      'fos_rt_web=g; HttpOnly; Path=/v1/auth/refresh',
    ]);
    expect(last().url).toBe('/v1/auth/google/callback?code=c&state=s');
  });

  it('reports health and readiness (Redis up)', async () => {
    await request(app.getHttpServer())
      .get('/health')
      .expect(200, { status: 'ok', version: 'dev', commit: 'unknown' });
    await request(app.getHttpServer())
      .get('/health/ready')
      .expect(200, { status: 'ok' });
    expect(calls).toHaveLength(0);
  });
});

describe('proxy', () => {
  let app: INestApplication;
  beforeAll(async () => {
    ({ app } = await makeApp());
  });

  it('passes status, body, query, raw bytes and every Set-Cookie through', async () => {
    const raw = '{"email" :  "a@b.c",\n"password":"x"}  ';
    const res = await request(app.getHttpServer())
      .post('/v1/auth/login?x=1&y=a%20b')
      .set('content-type', 'application/json')
      .set('cookie', 'fos_rt_web=old')
      .send(raw);
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ ok: true });
    expect(res.headers['x-upstream']).toBe('yes');
    expect(res.headers['set-cookie']).toEqual([
      'fos_rt_web=abc; HttpOnly; Path=/v1/auth/refresh',
      'other=1; Path=/',
    ]);
    expect(last().url).toBe('/v1/auth/login?x=1&y=a%20b');
    expect(last().body.toString()).toBe(raw);
    expect(last().headers['content-type']).toBe('application/json');
    expect(last().headers.cookie).toBe('fos_rt_web=old');
  });

  it('forwards binary bodies unchanged', async () => {
    const bytes = Buffer.from([0, 255, 1, 254, 128]);
    await request(app.getHttpServer())
      .post('/v1/auth/register')
      .set('content-type', 'application/octet-stream')
      .send(bytes);
    expect(last().body.equals(bytes)).toBe(true);
  });

  it('strips client identity headers and adds forwarding headers', async () => {
    await request(app.getHttpServer())
      .post('/v1/auth/refresh')
      .set('x-user-id', 'evil')
      .set('x-session-id', 'evil')
      .set('x-roles', 'admin')
      .set('x-forwarded-for', '6.6.6.6')
      .set('x-secret', 'nope');
    const h = last().headers;
    expect(h['x-user-id']).toBeUndefined();
    expect(h['x-session-id']).toBeUndefined();
    expect(h['x-roles']).toBeUndefined();
    expect(h['x-secret']).toBeUndefined();
    expect(h['x-forwarded-for']).toMatch(/127\.0\.0\.1$/);
  });

  it('sets security headers; no-store only under /v1/auth', async () => {
    const res = await request(app.getHttpServer()).post('/v1/auth/refresh');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    const other = await request(app.getHttpServer()).get('/nope');
    expect(other.headers['x-content-type-options']).toBe('nosniff');
    expect(other.headers['cache-control']).toBeUndefined();
    const authError = await request(app.getHttpServer()).get('/v1/auth/nope');
    expect(authError.status).toBe(404);
    expect(authError.headers['cache-control']).toBe('no-store');
  });

  it('forwards a valid correlation ID and returns it', async () => {
    const id = randomUUID();
    const res = await request(app.getHttpServer())
      .post('/v1/auth/refresh')
      .set('x-correlation-id', id);
    expect(res.headers['x-correlation-id']).toBe(id);
    expect(last().headers['x-correlation-id']).toBe(id);
  });

  it('generates a correlation ID when none is sent', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/auth/refresh')
      .set('x-correlation-id', 'not-a-uuid');
    const id = res.headers['x-correlation-id'];
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(last().headers['x-correlation-id']).toBe(id);
  });

  it('rejects bodies over 1 MB with 413 and accepts exactly 1 MB', async () => {
    const big = await request(app.getHttpServer())
      .post('/v1/auth/register')
      .set('content-type', 'application/octet-stream')
      .send(Buffer.alloc(1024 * 1024 + 1));
    expect(big.status).toBe(413);
    expect(big.body.code).toBe('PAYLOAD_TOO_LARGE');
    expect(calls).toHaveLength(0);
    await request(app.getHttpServer())
      .post('/v1/auth/register')
      .set('content-type', 'application/octet-stream')
      .send(Buffer.alloc(1024 * 1024))
      .expect(200);
  });
});

describe('access tokens', () => {
  let app: INestApplication;
  beforeAll(async () => {
    ({ app } = await makeApp());
  });
  const get = (path: string, bearer?: string) => {
    const r = request(app.getHttpServer()).get(path);
    return bearer === undefined
      ? r
      : r.set('authorization', `Bearer ${bearer}`);
  };

  it('accepts a valid token and sends verified identity upstream', async () => {
    const res = await get('/v1/me?a=1', await token({}))
      .set('x-user-id', 'evil')
      .set('x-roles', 'superuser');
    expect(res.status).toBe(200);
    const h = last().headers;
    expect(h['x-user-id']).toBe('user-1');
    expect(h['x-session-id']).toBe('s-1');
    expect(h['x-roles']).toBe('customer,admin');
    expect(h.authorization).toMatch(/^Bearer /);
  });

  it('returns 401 UNAUTHENTICATED for missing, malformed, expired, foreign-key and wrong-issuer tokens', async () => {
    const bad = [
      undefined,
      'garbage',
      await token({ exp: Math.floor(Date.now() / 1000) - 60 }),
      await token({}, otherKey),
      await token({ iss: 'someone-else' }),
    ];
    for (const b of bad) {
      const res = await get('/v1/me', b);
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('UNAUTHENTICATED');
    }
    expect(calls).toHaveLength(0);
  });

  it('returns 403 FORBIDDEN for the wrong audience', async () => {
    const res = await get('/v1/me', await token({ aud: 'fleetos-fleet' }));
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
    expect(calls).toHaveLength(0);
  });
});

describe('revocation', () => {
  it('rejects a revoked sid on fleet routes only', async () => {
    const { app, prefix } = await makeApp();
    const get = (path: string, bearer: string) =>
      request(app.getHttpServer())
        .get(path)
        .set('authorization', `Bearer ${bearer}`);
    await get('/v1/fleet/ping', await token({ aud: 'fleetos-web' })).expect(
      403,
    );
    const sid = randomUUID();
    const fleet = await token({ aud: 'fleetos-fleet', sid });
    await get('/v1/fleet/ping', fleet).expect(200);
    await redis.set(`${prefix}revoked:sid:${sid}`, '1');
    const res = await get('/v1/fleet/ping', fleet);
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHENTICATED');
    // customer (web) routes do not consult the revocation list
    await get('/v1/me', await token({ aud: 'fleetos-web', sid })).expect(200);
  });
});

describe('rate limits', () => {
  const hammer = async (
    app: INestApplication,
    path: string,
    allowed: number,
    windowSeconds: number,
  ): Promise<void> => {
    for (let i = 0; i < allowed; i++) {
      const ok = await request(app.getHttpServer()).post(path);
      expect(ok.status).toBeLessThan(300);
    }
    const res = await request(app.getHttpServer()).post(path);
    expect(res.status).toBe(429);
    expect(res.body.code).toBe('RATE_LIMITED');
    expect(res.headers['content-type']).toContain('application/problem+json');
    const wait = Number(res.headers['retry-after']);
    expect(wait).toBeGreaterThan(windowSeconds - 5);
    expect(wait).toBeLessThanOrEqual(windowSeconds);
    expect(calls).toHaveLength(allowed);
  };

  it('login: 20 per minute', async () => {
    const { app } = await makeApp();
    await hammer(app, '/v1/auth/login', 20, 60);
  });

  it('register: 10 per hour', async () => {
    const { app } = await makeApp();
    await hammer(app, '/v1/auth/register', 10, 3600);
  });

  it('password/forgot: 5 per hour', async () => {
    const { app } = await makeApp();
    await hammer(app, '/v1/auth/password/forgot', 5, 3600);
  });

  it('everything else: 300 per minute by default, configurable by env', async () => {
    const { app } = await makeApp({ RATE_LIMIT_DEFAULT_PER_MINUTE: '3' });
    await hammer(app, '/v1/auth/refresh', 3, 60);
  });

  it('counts each rule separately', async () => {
    const { app } = await makeApp();
    await hammer(app, '/v1/auth/password/forgot', 5, 3600);
    await request(app.getHttpServer()).post('/v1/auth/login').expect(201);
  });
});

describe('upstream failures', () => {
  it('maps a slow upstream to 504 UPSTREAM_TIMEOUT', async () => {
    const { app } = await makeApp({ UPSTREAM_TIMEOUT_MS: '300' });
    mode = 'slow';
    const res = await request(app.getHttpServer()).post('/v1/auth/refresh');
    expect(res.status).toBe(504);
    expect(res.body.code).toBe('UPSTREAM_TIMEOUT');
  });

  it('maps a refused connection to 502 UPSTREAM_UNAVAILABLE', async () => {
    const { app } = await makeApp({
      IDENTITY_URL: `http://127.0.0.1:${await closedPort()}`,
    });
    const res = await request(app.getHttpServer()).post('/v1/auth/login');
    expect(res.status).toBe(502);
    expect(res.body.code).toBe('UPSTREAM_UNAVAILABLE');
    expect(res.body.correlationId).toBe(res.headers['x-correlation-id']);
  });

  it('returns 502 when a protected route cannot reach the key set', async () => {
    const { app } = await makeApp({
      IDENTITY_URL: `http://127.0.0.1:${await closedPort()}`,
    });
    const res = await request(app.getHttpServer())
      .get('/v1/me')
      .set('authorization', `Bearer ${await token({})}`);
    expect(res.status).toBe(502);
  });
});

describe('Redis down', () => {
  let app: INestApplication;
  beforeAll(async () => {
    ({ app } = await makeApp({
      REDIS_URL: `redis://127.0.0.1:${await closedPort()}`,
    }));
  });

  it('fails open for rate limits', async () => {
    for (let i = 0; i < 22; i++) {
      await request(app.getHttpServer()).post('/v1/auth/login').expect(201);
    }
  });

  it('fails closed (503) for revocation checks on fleet routes', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/fleet/ping')
      .set('authorization', `Bearer ${await token({ aud: 'fleetos-fleet' })}`);
    expect(res.status).toBe(503);
    expect(res.body.code).toBe('SERVICE_UNAVAILABLE');
  });

  it('still serves customer routes and reports not ready', async () => {
    await request(app.getHttpServer())
      .get('/v1/me')
      .set('authorization', `Bearer ${await token({})}`)
      .expect(200);
    await request(app.getHttpServer()).get('/health').expect(200);
    await request(app.getHttpServer()).get('/health/ready').expect(503);
  });
});
