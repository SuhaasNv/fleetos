import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
} from '@nestjs/common';
import { problem } from '@fleetos/nest-kit';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { type AuthClaims, ISSUER, claimsFromPayload } from './claims';

export const AUTH_OPTIONS = Symbol('FLEETOS_AUTH_OPTIONS');

export interface AuthOptions {
  /** Identity's `/.well-known/jwks.json`. */
  jwksUrl: string;
  /** Called for fleet and admin tokens (never customer ones): true means the session was revoked. */
  isRevoked?: (sid: string) => Promise<boolean>;
}

/** The audience a route group accepts (ADR-0012): /v1/fleet and /v1/admin are separate apps. */
export function audienceForPath(url: string): string {
  const path = url.split('?')[0] ?? '';
  if (/^\/v1\/fleet(\/|$)/.test(path)) return 'fleetos-fleet';
  if (/^\/v1\/admin(\/|$)/.test(path)) return 'fleetos-admin';
  return 'fleetos-web';
}

/**
 * For services that do not sign tokens: verifies the Bearer token against Identity's JWKS and puts
 * the claims on `req.auth`. Wire it with `{ provide: AUTH_OPTIONS, useValue/useFactory }` and
 * `@UseGuards(JwksAuthGuard)`; put it on the controller so it runs before `RequirePermission`.
 */
@Injectable()
export class JwksAuthGuard implements CanActivate {
  private readonly jwks;

  constructor(@Inject(AUTH_OPTIONS) private readonly options: AuthOptions) {
    // Cached by jose; it refetches when a token carries an unknown kid.
    this.jwks = createRemoteJWKSet(new URL(options.jwksUrl));
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<{
      headers: Record<string, string | string[] | undefined>;
      originalUrl: string;
      auth?: AuthClaims;
    }>();
    const [scheme, token] = String(req.headers.authorization ?? '').split(' ');
    if (scheme?.toLowerCase() !== 'bearer' || !token) {
      throw problem('UNAUTHENTICATED', 401, 'Authentication required');
    }
    let claims: AuthClaims;
    try {
      const { payload } = await jwtVerify(token, this.jwks, {
        algorithms: ['ES256'],
        issuer: ISSUER,
        audience: audienceForPath(req.originalUrl),
      });
      claims = claimsFromPayload(payload);
    } catch {
      throw problem('UNAUTHENTICATED', 401, 'Authentication required');
    }
    if (
      claims.audience !== 'fleetos-web' &&
      (await this.options.isRevoked?.(claims.sid))
    ) {
      throw problem('UNAUTHENTICATED', 401, 'Authentication required');
    }
    req.auth = claims;
    return true;
  }
}
