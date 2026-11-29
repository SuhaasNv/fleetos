import { generateKeyPairSync } from 'node:crypto';
import { SignJWT, decodeProtectedHeader } from 'jose';
import type { Config } from './config';
import { TokenService, hashToken, newOpaqueToken } from './token.service';

async function service(pem?: string): Promise<TokenService> {
  const tokens = new TokenService({ JWT_PRIVATE_KEY: pem } as Config);
  await tokens.onModuleInit();
  return tokens;
}

const claims = {
  userId: '0193b2c4-0000-7000-8000-000000000001',
  sid: '0193b2c4-0000-7000-8000-000000000002',
  roles: ['CUSTOMER'],
  audience: 'fleetos-web',
};

describe('access tokens (ADR-0012)', () => {
  it('signs ES256 with a kid and the contract claims, and verifies them', async () => {
    const tokens = await service();
    const jwt = await tokens.sign(claims);
    const header = decodeProtectedHeader(jwt);
    expect(header).toMatchObject({
      alg: 'ES256',
      kid: tokens.jwks.keys[0]?.kid,
    });
    const payload = JSON.parse(
      Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString(),
    );
    expect(payload).toMatchObject({
      iss: 'fleetos-identity',
      aud: 'fleetos-web',
      sub: claims.userId,
      sid: claims.sid,
      roles: ['CUSTOMER'],
    });
    expect(payload.exp - payload.iat).toBe(900);
    expect(await tokens.verify(jwt)).toEqual({ ...claims, groups: [] });
  });

  it('puts the operator id in opr for operator roles only', async () => {
    const tokens = await service();
    const jwt = await tokens.sign({ ...claims, operatorId: 'op-1' });
    expect(
      JSON.parse(Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString()),
    ).toMatchObject({ opr: 'op-1' });
  });

  it('carries admin groups and the operator id through sign and verify', async () => {
    const tokens = await service();
    const jwt = await tokens.sign({
      ...claims,
      audience: 'fleetos-admin',
      roles: ['PLATFORM_ADMIN'],
      groups: ['SUPPORT', 'FINANCE'],
    });
    expect(await tokens.verify(jwt)).toMatchObject({
      groups: ['SUPPORT', 'FINANCE'],
    });
    expect(
      await tokens.verify(await tokens.sign({ ...claims, operatorId: 'op-1' })),
    ).toMatchObject({ operatorId: 'op-1', groups: [] });
  });

  it('rejects a token signed by another key', async () => {
    const other = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const forged = await new SignJWT({ sid: claims.sid, roles: [] })
      .setProtectedHeader({ alg: 'ES256' })
      .setIssuer('fleetos-identity')
      .setSubject(claims.userId)
      .setAudience('fleetos-web')
      .setExpirationTime('15m')
      .sign(other.privateKey);
    await expect((await service()).verify(forged)).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHENTICATED',
    });
  });

  it('rejects an expired token', async () => {
    const tokens = await service();
    const jwt = await tokens.sign(claims);
    jest.useFakeTimers({
      now: Date.now() + 16 * 60_000,
      doNotFake: [
        'nextTick',
        'setImmediate',
        'setTimeout',
        'setInterval',
        'queueMicrotask',
      ],
    });
    try {
      await expect(tokens.verify(jwt)).rejects.toMatchObject({ status: 401 });
    } finally {
      jest.useRealTimers();
    }
    await expect(tokens.verify(jwt)).resolves.toBeDefined();
  });

  it('rejects a wrong issuer, a wrong audience and garbage', async () => {
    const pair = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const pem = pair.privateKey
      .export({ type: 'pkcs8', format: 'pem' })
      .toString();
    const tokens = await service(pem);
    const sign = (iss: string, aud: string) =>
      new SignJWT({ sid: claims.sid, roles: [] })
        .setProtectedHeader({ alg: 'ES256' })
        .setIssuer(iss)
        .setSubject(claims.userId)
        .setAudience(aud)
        .setExpirationTime('15m')
        .sign(pair.privateKey);
    await expect(
      tokens.verify(await sign('someone-else', 'fleetos-web')),
    ).rejects.toMatchObject({ status: 401 });
    await expect(
      tokens.verify(await sign('fleetos-identity', 'other-aud')),
    ).rejects.toMatchObject({ status: 401 });
    await expect(tokens.verify('not.a.jwt')).rejects.toMatchObject({
      status: 401,
    });
  });

  it('loads JWT_PRIVATE_KEY from PEM, also with escaped newlines', async () => {
    const pem = generateKeyPairSync('ec', { namedCurve: 'P-256' })
      .privateKey.export({ type: 'pkcs8', format: 'pem' })
      .toString();
    const a = await service(pem);
    const b = await service(pem.replaceAll('\n', '\\n'));
    expect(a.jwks.keys[0]?.kid).toBe(b.jwks.keys[0]?.kid);
    expect(a.jwks.keys[0]).toMatchObject({
      kty: 'EC',
      crv: 'P-256',
      alg: 'ES256',
      use: 'sig',
    });
    expect(a.jwks.keys[0]).not.toHaveProperty('d');
  });
});

describe('opaque tokens', () => {
  it('are 256-bit base64url and stored only as SHA-256', () => {
    const { token, hash } = newOpaqueToken();
    expect(Buffer.from(token, 'base64url').length).toBe(32);
    expect(hash).toBe(hashToken(token));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(newOpaqueToken().token).not.toBe(token);
  });
});
