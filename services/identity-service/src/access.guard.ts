import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  createParamDecorator,
} from '@nestjs/common';
import { problem } from '@fleetos/nest-kit';
import type { Request } from 'express';
import { SessionService } from './session.service';
import { type AuthClaims, TokenService, clientOf } from './token.service';

type AuthedRequest = Request & { auth?: AuthClaims };

/**
 * Verifies the Bearer token itself (defence in depth, ADR-0012). The gateway also does, but this
 * service trusts only the token's claims, never the X-User-Id headers it forwards.
 */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly tokens: TokenService,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const header = req.header('authorization') ?? '';
    const [scheme, token] = header.split(' ');
    if (scheme?.toLowerCase() !== 'bearer' || !token) {
      throw problem('UNAUTHENTICATED', 401, 'Authentication required');
    }
    const claims = await this.tokens.verify(token);
    // Fleet and admin sessions can be revoked early through the Redis list.
    if (
      clientOf(claims.audience) !== 'web' &&
      (await this.sessions.isRevoked(claims.sid))
    ) {
      throw problem('UNAUTHENTICATED', 401, 'Authentication required');
    }
    req.auth = claims;
    return true;
  }
}

/** The verified token claims of the current request (use together with `AccessGuard`). */
export const Auth = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthClaims => {
    const claims = ctx.switchToHttp().getRequest<AuthedRequest>().auth;
    if (!claims)
      throw problem('UNAUTHENTICATED', 401, 'Authentication required');
    return claims;
  },
);
