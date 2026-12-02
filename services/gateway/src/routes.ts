export type Upstream = 'identity' | 'fleet';

export interface Route {
  methods: string[];
  /** Exact path, or a prefix ending in `/*`. */
  path: string;
  upstream: Upstream;
  /** Needs a verified access token. */
  auth: boolean;
  /** Request body limit in bytes; 1 MB when absent. */
  maxBodyBytes?: number;
}

export const DEFAULT_MAX_BODY_BYTES = 1024 * 1024;
/** Vehicle photo uploads: 5 MB file plus multipart overhead (ADR-0022). */
export const PHOTO_MAX_BODY_BYTES = 6 * 1024 * 1024;

const identity = (
  path: string,
  auth: boolean,
  methods: string[] = ['POST'],
): Route => ({ methods, path, upstream: 'identity', auth });

const fleet = (
  path: string,
  auth: boolean,
  methods: string[],
  maxBodyBytes?: number,
): Route => ({
  methods,
  path,
  upstream: 'fleet',
  auth,
  ...(maxBodyBytes !== undefined && { maxBodyBytes }),
});

const ALL_WRITES = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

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
  // Invitations (Identity). Preview and accept are public: the token is the credential.
  identity('/v1/auth/invitations/accept', false),
  identity('/v1/auth/invitations/*', false, ['GET']),
  identity('/v1/admin/operators/*/invitations', true),
  // Staff live in Identity; listed before the general fleet lines so they win.
  identity('/v1/fleet/staff', true, ['GET']),
  identity('/v1/fleet/staff/*', true, ['GET', 'POST', 'PATCH']),
  // Fleet.
  fleet('/v1/catalog/categories', false, ['GET']),
  fleet('/v1/catalog/locations', false, ['GET']),
  fleet('/v1/catalog/photos/*', false, ['GET']),
  fleet('/v1/fleet/vehicles/*/photos', true, ['POST'], PHOTO_MAX_BODY_BYTES),
  fleet('/v1/fleet/operator', true, ['GET', 'PATCH']),
  fleet('/v1/fleet/locations', true, ['GET', 'POST']),
  fleet('/v1/fleet/locations/*', true, ['GET', 'PATCH']),
  fleet('/v1/fleet/vehicles', true, ['GET', 'POST']),
  fleet('/v1/fleet/vehicles/*', true, ALL_WRITES),
  fleet('/v1/admin/categories', true, ['GET', 'POST']),
  fleet('/v1/admin/categories/*', true, ['PATCH', 'DELETE']),
  fleet('/v1/admin/operators', true, ['GET', 'POST']),
  fleet('/v1/admin/operators/*', true, ['GET']),
];

// Dot segments or encoded separators could walk out of the table once the upstream URL is built.
const UNSAFE_PATH = /\/\.\.?(\/|$)|%2e|%2f|%5c|\\/i;

export function matchRoute(method: string, path: string): Route | undefined {
  if (UNSAFE_PATH.test(path)) return undefined;
  return ROUTES.find((r) => {
    if (!r.methods.includes(method)) return false;
    if (r.path.includes('/*/')) {
      // One path segment in the middle, e.g. /v1/fleet/vehicles/*/photos.
      const [head = '', tail = ''] = r.path.split('/*/');
      return (
        path.startsWith(head + '/') &&
        path.endsWith('/' + tail) &&
        !path
          .slice(head.length + 1, path.length - tail.length - 1)
          .includes('/') &&
        path.length > head.length + tail.length + 2
      );
    }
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
