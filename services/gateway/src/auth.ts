import { Inject, Injectable } from '@nestjs/common';
import { logger, problem } from '@fleetos/nest-kit';
import type Redis from 'ioredis';
import { createRemoteJWKSet, errors, jwtVerify } from 'jose';
import { CONFIG, type Config, REDIS } from './config';
import type { Audience } from './routes';

export interface Identity {
  userId: string;
  sessionId: string;
  roles: string[];
}

const unauthenticated = () =>
  problem('UNAUTHENTICATED', 401, 'Authentication required');

@Injectable()
export class AuthService {
  private readonly jwks;

  constructor(
    @Inject(CONFIG) cfg: Config,
    @Inject(REDIS) private readonly redis: Redis,
  ) {
    // Cached by jose; it refetches (at most every 30 s) when a token carries an unknown kid.
    this.jwks = createRemoteJWKSet(
      new URL('/.well-known/jwks.json', cfg.IDENTITY_URL),
      { timeoutDuration: cfg.UPSTREAM_TIMEOUT_MS },
    );
  }

  async authenticate(
    authorization: string | undefined,
    audience: Audience,
  ): Promise<Identity> {
    const token = /^Bearer (\S+)$/i.exec(authorization ?? '')?.[1];
    if (token === undefined) throw unauthenticated();

    let payload;
    try {
      ({ payload } = await jwtVerify(token, this.jwks, {
        algorithms: ['ES256'],
        issuer: 'fleetos-identity',
        audience,
      }));
    } catch (error) {
      throw this.mapJwtError(error);
    }

    const { sub, sid, roles } = payload;
    if (typeof sub !== 'string' || typeof sid !== 'string') {
      throw unauthenticated();
    }
    if (audience !== 'fleetos-web') await this.assertNotRevoked(sid);
    return {
      userId: sub,
      sessionId: sid,
      roles: Array.isArray(roles) ? roles.map(String) : [],
    };
  }

  private mapJwtError(error: unknown): Error {
    if (
      error instanceof errors.JWTClaimValidationFailed &&
      error.claim === 'aud'
    ) {
      return problem('FORBIDDEN', 403, 'Not allowed');
    }
    // Could not reach the key set (not a bad token): Identity is the problem, not the caller.
    if (
      !(error instanceof errors.JOSEError) ||
      error.code === 'ERR_JWKS_TIMEOUT' ||
      error.code === 'ERR_JOSE_GENERIC'
    ) {
      logger.error({ err: error }, 'cannot verify token: key set unavailable');
      return problem(
        'UPSTREAM_UNAVAILABLE',
        502,
        'Upstream service unavailable',
      );
    }
    return unauthenticated();
  }

  /** Fails closed: if Redis cannot answer, fleet and admin calls are refused. */
  private async assertNotRevoked(sid: string): Promise<void> {
    let revoked: number;
    try {
      revoked = await this.redis.exists(`revoked:sid:${sid}`);
    } catch (error) {
      logger.error({ err: error }, 'revocation check unavailable');
      throw problem('SERVICE_UNAVAILABLE', 503, 'Service unavailable');
    }
    if (revoked > 0) throw unauthenticated();
  }
}
