import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { ExecutionContext } from '@nestjs/common';
import {
  type JWK,
  type KeyLike,
  SignJWT,
  exportJWK,
  generateKeyPair,
} from 'jose';
import type { AuthClaims } from './claims';
import { JwksAuthGuard, audienceForPath } from './jwks.guard';

interface Req {
  headers: { authorization?: string };
  originalUrl: string;
  auth?: AuthClaims;
}
const ctx = (req: Req) =>
  ({ switchToHttp: () => ({ getRequest: () => req }) }) as ExecutionContext;
const unauthenticated = expect.objectContaining({
  status: 401,
  code: 'UNAUTHENTICATED',
});

describe('JwksAuthGuard', () => {
  let server: Server;
  let privateKey: KeyLike;
  let jwksUrl: string;
  const revoked = new Set<string>();
  const lookups: string[] = [];

  const sign = (
    over: { aud?: string; iss?: string; exp?: string; key?: KeyLike } = {},
  ) =>
    new SignJWT({
      sid: 's-1',
      roles: ['OPERATOR_STAFF'],
      opr: 'op-1',
      loc: ['l-1'],
    })
      .setProtectedHeader({ alg: 'ES256', kid: 'k1' })
      .setIssuer(over.iss ?? 'fleetos-identity')
      .setSubject('u-1')
      .setAudience(over.aud ?? 'fleetos-fleet')
      .setIssuedAt()
      .setExpirationTime(over.exp ?? '5m')
      .sign(over.key ?? privateKey);

  const run = async (token?: string, url = '/v1/fleet/vehicles') => {
    const guard = new JwksAuthGuard({
      jwksUrl,
      isRevoked: (sid) => {
        lookups.push(sid);
        return Promise.resolve(revoked.has(sid));
      },
    });
    const req: Req = {
      headers: token ? { authorization: `Bearer ${token}` } : {},
      originalUrl: url,
    };
    return { ok: await guard.canActivate(ctx(req)), req };
  };

  beforeAll(async () => {
    const pair = await generateKeyPair('ES256');
    privateKey = pair.privateKey;
    const jwk: JWK = {
      ...(await exportJWK(pair.publicKey)),
      kid: 'k1',
      alg: 'ES256',
    };
    server = createServer((_req, res) => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ keys: [jwk] }));
    });
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    const { port } = server.address() as AddressInfo;
    jwksUrl = `http://127.0.0.1:${port}/jwks.json`;
  });
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  it('accepts a valid token and puts the claims on the request', async () => {
    const { ok, req } = await run(await sign());
    expect(ok).toBe(true);
    expect(req.auth).toEqual({
      userId: 'u-1',
      sid: 's-1',
      roles: ['OPERATOR_STAFF'],
      groups: [],
      operatorId: 'op-1',
      locationIds: ['l-1'],
      audience: 'fleetos-fleet',
    });
  });

  it('rejects a missing header, an expired token, a wrong audience and a wrong issuer', async () => {
    await expect(run()).rejects.toEqual(unauthenticated);
    await expect(run(await sign({ exp: '-1m' }))).rejects.toEqual(
      unauthenticated,
    );
    await expect(run(await sign({ aud: 'fleetos-web' }))).rejects.toEqual(
      unauthenticated,
    );
    await expect(run(await sign({ iss: 'someone-else' }))).rejects.toEqual(
      unauthenticated,
    );
  });

  it('rejects a token signed by another key', async () => {
    const other = await generateKeyPair('ES256');
    await expect(run(await sign({ key: other.privateKey }))).rejects.toEqual(
      unauthenticated,
    );
  });

  it('rejects a revoked fleet session but never looks up customer tokens', async () => {
    revoked.add('s-1');
    await expect(run(await sign())).rejects.toEqual(unauthenticated);
    lookups.length = 0;
    const { ok } = await run(await sign({ aud: 'fleetos-web' }), '/v1/catalog');
    expect(ok).toBe(true);
    expect(lookups).toEqual([]);
    revoked.clear();
  });

  it('picks the audience from the route group', () => {
    expect(audienceForPath('/v1/fleet/vehicles?x=1')).toBe('fleetos-fleet');
    expect(audienceForPath('/v1/admin/operators')).toBe('fleetos-admin');
    expect(audienceForPath('/v1/fleetx')).toBe('fleetos-web');
    expect(audienceForPath('/v1/catalog/categories')).toBe('fleetos-web');
  });
});
