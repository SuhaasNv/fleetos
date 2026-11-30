import { type ExecutionContext, createParamDecorator } from '@nestjs/common';
import { problem } from '@fleetos/nest-kit';

export const ISSUER = 'fleetos-identity';

/** What a verified access token says about the caller (ADR-0012). `loc` is the staff location list. */
export interface AuthClaims {
  userId: string;
  sid: string;
  roles: string[];
  /** Admin permission groups (platform admins only). */
  groups: string[];
  /** The operator an operator-role user belongs to. */
  operatorId?: string;
  /** Locations a staff member is assigned to. */
  locationIds?: string[];
  audience: string;
}

/** Maps a signature-checked JWT payload to claims. Throws when a required claim is missing. */
export function claimsFromPayload(
  payload: Record<string, unknown>,
): AuthClaims {
  const { sub, sid, roles, aud, groups, opr, loc } = payload;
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
    ...(Array.isArray(loc) && { locationIds: loc.map(String) }),
    audience: aud,
  };
}

/** The verified token claims of the current request (use together with an authentication guard). */
export const Auth = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthClaims => {
    const claims = ctx.switchToHttp().getRequest<{ auth?: AuthClaims }>().auth;
    if (!claims)
      throw problem('UNAUTHENTICATED', 401, 'Authentication required');
    return claims;
  },
);
