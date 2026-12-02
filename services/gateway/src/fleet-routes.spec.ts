import { randomUUID } from 'node:crypto';
import { type IncomingHttpHeaders, type Server, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import { SignJWT, exportJWK, generateKeyPair, type KeyLike } from 'jose';
import request from 'supertest';
import { AppModule } from './app.module';

interface Call {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  body: Buffer;
}

const ID = '0193b2c4-0000-7000-8000-000000000002';
const RUN = `gwfleet:${randomUUID()}:`;

let key: KeyLike;
let app: INestApplication;
let redis: Redis;
const servers: Server[] = [];
const identityCalls: Call[] = [];
const fleetCalls: Call[] = [];
let jwk: object;

async function stub(
  calls: Call[],
  extra?: (url: string) => string | undefined,
) {
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const body = extra?.(req.url ?? '');
      if (body !== undefined) {
        res.setHeader('content-type', 'application/json');
        res.end(body);
        return;
      }
      calls.push({
        method: req.method ?? '',
        url: req.url ?? '',
        headers: req.headers,
        body: Buffer.concat(chunks),
      });
      res.setHeader('content-type', 'application/json');
      res.setHeader('etag', '"v3"');
      res.end('{"ok":true}');
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  servers.push(server);
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const token = (aud: string) =>
  new SignJWT({ roles: ['OPERATOR_ADMIN'], sid: 's-1' })
    .setProtectedHeader({ alg: 'ES256', kid: 'k1' })
    .setSubject('user-1')
    .setIssuer('fleetos-identity')
    .setAudience(aud)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(key);

beforeAll(async () => {
  const pair = await generateKeyPair('ES256');
  key = pair.privateKey;
  jwk = { ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'ES256' };
  const identityUrl = await stub(identityCalls, (url) =>
    url === '/.well-known/jwks.json'
      ? JSON.stringify({ keys: [jwk] })
      : undefined,
  );
  const fleetUrl = await stub(fleetCalls);
  Object.assign(process.env, {
    IDENTITY_URL: identityUrl,
    FLEET_URL: fleetUrl,
    REDIS_URL: 'redis://127.0.0.1:6379',
    REDIS_KEY_PREFIX: RUN,
    RATE_LIMIT_DEFAULT_PER_MINUTE: '10000',
  });
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  app = moduleRef.createNestApplication({ bodyParser: false });
  await app.init();
  redis = new Redis('redis://127.0.0.1:6379');
});

afterAll(async () => {
  await app.close();
  for (const s of servers) {
    s.closeAllConnections();
    await new Promise((r) => s.close(r));
  }
  const keys = await redis.keys(`${RUN}*`);
  if (keys.length > 0) await redis.del(...keys);
  redis.disconnect();
});

beforeEach(() => {
  identityCalls.length = 0;
  fleetCalls.length = 0;
});

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
const call = (method: string, path: string, t?: string) => {
  const r = request(app.getHttpServer())[method.toLowerCase() as Method](path);
  return t ? r.set('authorization', `Bearer ${t}`) : r;
};

describe('fleet routes', () => {
  it.each([
    '/v1/catalog/categories',
    '/v1/catalog/locations?limit=5',
    `/v1/catalog/photos/${ID}/${ID}-400.webp`,
  ])('GET %s is public and goes to fleet', async (path) => {
    await call('GET', path).expect(200);
    expect(fleetCalls.at(-1)).toMatchObject({ method: 'GET', url: path });
    expect(
      identityCalls.filter((c) => c.url !== '/.well-known/jwks.json'),
    ).toHaveLength(0);
  });

  it.each([
    ['GET', '/v1/fleet/operator'],
    ['PATCH', '/v1/fleet/operator'],
    ['GET', '/v1/fleet/locations'],
    ['POST', '/v1/fleet/locations'],
    ['PATCH', `/v1/fleet/locations/${ID}`],
    ['GET', '/v1/fleet/vehicles?q=sgx'],
    ['POST', '/v1/fleet/vehicles'],
    ['PATCH', `/v1/fleet/vehicles/${ID}`],
    ['POST', `/v1/fleet/vehicles/${ID}/listing`],
    ['DELETE', `/v1/fleet/vehicles/${ID}/listing`],
    ['PUT', `/v1/fleet/vehicles/${ID}/status`],
    ['POST', `/v1/fleet/vehicles/${ID}/photos`],
    ['PATCH', `/v1/fleet/vehicles/${ID}/photos/${ID}`],
    ['DELETE', `/v1/fleet/vehicles/${ID}/photos/${ID}`],
    ['GET', `/v1/fleet/vehicles/${ID}/maintenance`],
    ['POST', `/v1/fleet/vehicles/${ID}/maintenance`],
    ['POST', `/v1/fleet/vehicles/${ID}/maintenance/${ID}/complete`],
    ['POST', `/v1/fleet/vehicles/${ID}/maintenance/${ID}/cancel`],
  ])('%s %s needs a fleet token and reaches fleet', async (method, path) => {
    await call(method, path).expect(401);
    expect(fleetCalls).toHaveLength(0);
    await call(method, path, await token('fleetos-web')).expect(403);
    await call(method, path, await token('fleetos-fleet')).expect(200);
    expect(fleetCalls.at(-1)).toMatchObject({ method, url: path });
  });

  it.each([
    ['GET', '/v1/admin/categories'],
    ['POST', '/v1/admin/categories'],
    ['PATCH', `/v1/admin/categories/${ID}`],
    ['DELETE', `/v1/admin/categories/${ID}`],
    ['GET', '/v1/admin/operators'],
    ['POST', '/v1/admin/operators'],
    ['GET', `/v1/admin/operators/${ID}`],
  ])('%s %s needs an admin token and reaches fleet', async (method, path) => {
    await call(method, path).expect(401);
    await call(method, path, await token('fleetos-fleet')).expect(403);
    await call(method, path, await token('fleetos-admin')).expect(200);
    expect(fleetCalls.at(-1)).toMatchObject({ method, url: path });
  });

  it('sends staff and invitation lines to identity, never to fleet', async () => {
    for (const [method, path, aud] of [
      ['GET', '/v1/fleet/staff', 'fleetos-fleet'],
      ['POST', '/v1/fleet/staff/invitations', 'fleetos-fleet'],
      ['PATCH', `/v1/fleet/staff/${ID}`, 'fleetos-fleet'],
      ['POST', `/v1/admin/operators/${ID}/invitations`, 'fleetos-admin'],
    ] as const) {
      await call(method, path, await token(aud)).expect(200);
      const seen = identityCalls.at(-1);
      expect(seen).toMatchObject({ method, url: path });
    }
    expect(fleetCalls).toHaveLength(0);
  });

  it('invitation preview and accept are public and go to identity', async () => {
    await call('GET', '/v1/auth/invitations/abc123').expect(200);
    expect(identityCalls.at(-1)).toMatchObject({
      method: 'GET',
      url: '/v1/auth/invitations/abc123',
    });
    expect(identityCalls.at(-1)?.headers['x-user-id']).toBeUndefined();
    await call('POST', '/v1/auth/invitations/accept')
      .send({ token: 't' })
      .expect(200);
    expect(identityCalls.at(-1)).toMatchObject({
      method: 'POST',
      url: '/v1/auth/invitations/accept',
    });
    expect(fleetCalls).toHaveLength(0);
  });

  it('forwards If-Match and returns the ETag', async () => {
    const res = await call(
      'PATCH',
      `/v1/fleet/vehicles/${ID}`,
      await token('fleetos-fleet'),
    )
      .set('if-match', '"v2"')
      .send({ seats: 4 })
      .expect(200);
    expect(fleetCalls.at(-1)?.headers['if-match']).toBe('"v2"');
    expect(res.headers.etag).toBe('"v3"');
  });

  it('allows 6 MB only on the photo upload route and 1 MB everywhere else', async () => {
    const t = await token('fleetos-fleet');
    const photo = `/v1/fleet/vehicles/${ID}/photos`;
    const big = Buffer.alloc(5 * 1024 * 1024 + 1000);
    await call('POST', photo, t)
      .set('content-type', 'application/octet-stream')
      .send(big)
      .expect(200);
    expect(fleetCalls.at(-1)?.body.length).toBe(big.length);
    const over = await call('POST', photo, t)
      .set('content-type', 'application/octet-stream')
      .send(Buffer.alloc(6 * 1024 * 1024 + 1));
    expect(over.status).toBe(413);
    expect(over.body.detail).toBe('Limit is 6 MB');
    fleetCalls.length = 0;
    for (const path of [
      '/v1/fleet/vehicles',
      `/v1/fleet/vehicles/${ID}/maintenance`,
    ]) {
      const res = await call('POST', path, t)
        .set('content-type', 'application/octet-stream')
        .send(Buffer.alloc(1024 * 1024 + 1));
      expect(res.status).toBe(413);
      expect(res.body.detail).toBe('Limit is 1 MB');
    }
    expect(fleetCalls).toHaveLength(0);
  });

  it.each([
    ['POST', '/v1/catalog/categories'],
    ['DELETE', '/v1/catalog/locations'],
    ['PUT', '/v1/fleet/operator'],
    ['POST', '/v1/admin/operators/x/y'],
    ['POST', '/v1/fleet/vehicles/%2e%2e/staff'],
  ])('%s %s is not routed to fleet', async (method, path) => {
    const res = await call(method, path, await token('fleetos-admin'));
    expect([404, 405]).toContain(res.status);
    expect(fleetCalls).toHaveLength(0);
  });
});
