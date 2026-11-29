import {
  type KeyObject,
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
} from 'node:crypto';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { logger, problem } from '@fleetos/nest-kit';
import {
  type JWK,
  SignJWT,
  calculateJwkThumbprint,
  exportJWK,
  jwtVerify,
} from 'jose';
import { CONFIG, type Config } from './config';

export const ISSUER = 'fleetos-identity';
export const ACCESS_TOKEN_SECONDS = 900;

export const CLIENTS = ['web', 'fleet', 'admin'] as const;
export type Client = (typeof CLIENTS)[number];
export const audienceOf = (client: Client): string => `fleetos-${client}`;
export const clientOf = (audience: string): Client =>
  audience.replace('fleetos-', '') as Client;

export interface AuthClaims {
  userId: string;
  sid: string;
  roles: string[];
  /** Admin permission groups (platform admins only). */
  groups: string[];
  /** The operator an operator-role user belongs to. */
  operatorId?: string;
  audience: string;
}

/** 256-bit random token (refresh, verification, reset): the value for the client and the SHA-256 we store. */
export function newOpaqueToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashToken(token) };
}

export const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

/** Signs and verifies ES256 access tokens (ADR-0012) and publishes the public key. */
@Injectable()
export class TokenService implements OnModuleInit {
  private privateKey!: KeyObject;
  private publicKey!: KeyObject;
  private publicJwk!: JWK;

  constructor(@Inject(CONFIG) private readonly config: Config) {}

  async onModuleInit(): Promise<void> {
    if (this.config.JWT_PRIVATE_KEY) {
      const pem = this.config.JWT_PRIVATE_KEY.replaceAll('\\n', '\n');
      this.privateKey = createPrivateKey(pem);
    } else {
      logger.warn(
        'JWT_PRIVATE_KEY is not set: generated a temporary signing key. Tokens stop working on restart. Development only.',
      );
      this.privateKey = generateKeyPairSync('ec', {
        namedCurve: 'P-256',
      }).privateKey;
    }
    this.publicKey = createPublicKey(this.privateKey);
    const jwk = await exportJWK(this.publicKey);
    this.publicJwk = {
      ...jwk,
      kid: await calculateJwkThumbprint(jwk),
      alg: 'ES256',
      use: 'sig',
    };
  }

  get jwks(): { keys: JWK[] } {
    return { keys: [this.publicJwk] };
  }

  sign(input: {
    userId: string;
    sid: string;
    roles: string[];
    groups?: string[];
    audience: string;
    operatorId?: string | null;
  }): Promise<string> {
    return new SignJWT({
      sid: input.sid,
      roles: input.roles,
      ...(input.groups && input.groups.length > 0 && { groups: input.groups }),
      ...(input.operatorId && { opr: input.operatorId }),
    })
      .setProtectedHeader({ alg: 'ES256', kid: this.publicJwk.kid, typ: 'JWT' })
      .setIssuer(ISSUER)
      .setSubject(input.userId)
      .setAudience(input.audience)
      .setIssuedAt()
      .setExpirationTime(`${ACCESS_TOKEN_SECONDS}s`)
      .sign(this.privateKey);
  }

  /** Verifies signature, issuer, audience and expiry. Throws 401 UNAUTHENTICATED on any failure. */
  async verify(token: string): Promise<AuthClaims> {
    try {
      const { payload } = await jwtVerify(token, this.publicKey, {
        algorithms: ['ES256'],
        issuer: ISSUER,
        audience: CLIENTS.map(audienceOf),
      });
      const { sub, sid, roles, aud, groups, opr } = payload;
      if (
        typeof sub !== 'string' ||
        typeof sid !== 'string' ||
        !Array.isArray(roles) ||
        typeof aud !== 'string'
      ) {
        throw new Error('missing claims');
      }
      return {
        userId: sub,
        sid,
        roles: roles.map(String),
        groups: Array.isArray(groups) ? groups.map(String) : [],
        ...(typeof opr === 'string' && { operatorId: opr }),
        audience: aud,
      };
    } catch {
      throw problem('UNAUTHENTICATED', 401, 'Authentication required');
    }
  }
}
