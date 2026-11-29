export type Upstream = 'identity';

export interface Route {
  methods: string[];
  /** Exact path, or a prefix ending in `/*`. */
  path: string;
  upstream: Upstream;
  /** Needs a verified access token. */
  auth: boolean;
}

const identity = (
  path: string,
  auth: boolean,
  methods: string[] = ['POST'],
): Route => ({ methods, path, upstream: 'identity', auth });

/** The whole public surface. Later services add lines here; anything not listed is a 404. */
export const ROUTES: Route[] = [
  identity('/v1/auth/register', false),
  identity('/v1/auth/verify-email', false),
  identity('/v1/auth/login', false),
  identity('/v1/auth/refresh', false),
  identity('/v1/auth/password/forgot', false),
  identity('/v1/auth/password/reset', false),
  identity('/v1/auth/providers', false, ['GET']),
  identity('/v1/auth/google/start', false, ['GET']),
  identity('/v1/auth/google/callback', false, ['GET']),
  identity('/v1/auth/verify-email/resend', true),
  identity('/v1/auth/logout', true),
  identity('/v1/auth/mfa/*', false),
  identity('/v1/me', true, ['GET', 'PATCH']),
  identity('/v1/me/password', true),
  identity('/v1/me/sessions', true, ['GET', 'DELETE']),
  identity('/v1/me/sessions/*', true, ['GET', 'DELETE']),
];

// Dot segments or encoded separators could walk out of the table once the upstream URL is built.
const UNSAFE_PATH = /\/\.\.?(\/|$)|%2e|%2f|%5c|\\/i;

export function matchRoute(method: string, path: string): Route | undefined {
  if (UNSAFE_PATH.test(path)) return undefined;
  return ROUTES.find((r) => {
    if (!r.methods.includes(method)) return false;
    if (!r.path.endsWith('/*')) return r.path === path;
    const prefix = r.path.slice(0, -1);
    return path.startsWith(prefix) && path.length > prefix.length;
  });
}

export type Audience = 'fleetos-web' | 'fleetos-fleet' | 'fleetos-admin';

export function audienceFor(path: string): Audience {
  if (path.startsWith('/v1/fleet/')) return 'fleetos-fleet';
  if (path.startsWith('/v1/admin/')) return 'fleetos-admin';
  return 'fleetos-web';
}
