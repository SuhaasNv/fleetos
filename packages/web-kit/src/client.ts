/** Which FleetOS app is signing in; sent as `client` on login. */
export type ClientName = 'web' | 'fleet' | 'admin';

export interface User {
  id: string;
  email: string;
  fullName: string;
  emailVerified: boolean;
  roles: string[];
}

export interface Session {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  user: User;
}

export interface FieldError {
  field: string;
  code: string;
  message: string;
}

/** RFC 9457 problem details as returned by every FleetOS service. */
export interface Problem {
  title: string;
  status: number;
  code?: string;
  detail?: string;
  errors?: FieldError[];
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly problem: Problem | null,
    /** Seconds from the Retry-After header, if any. */
    readonly retryAfter: number | null,
  ) {
    super(problem?.title ?? `Request failed (${status})`);
  }
}

// Access token lives in memory only; never localStorage or sessionStorage.
let accessToken: string | null = null;
let refreshing: Promise<Session | null> | null = null;
let onSignedOut: (() => void) | null = null;

export function setSignedOutHandler(handler: (() => void) | null): void {
  onSignedOut = handler;
}

export function clearToken(): void {
  accessToken = null;
}

export function setSession(session: Session): void {
  accessToken = session.accessToken;
}

async function toApiError(res: Response): Promise<ApiError> {
  let problem: Problem | null = null;
  try {
    problem = (await res.json()) as Problem;
  } catch {
    // Not JSON (for example a proxy error page): fall back to the status.
  }
  const header = res.headers.get('Retry-After');
  const seconds = header === null ? NaN : Number(header);
  return new ApiError(
    res.status,
    problem,
    Number.isFinite(seconds) ? seconds : null,
  );
}

async function send(
  path: string,
  method: string,
  body: unknown,
  token: string | null,
): Promise<Response> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    return await fetch(new URL(path, window.location.origin), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError(
      0,
      {
        title: 'Cannot reach the server. Check your connection and try again.',
        status: 0,
      },
      null,
    );
  }
}

/** Rotate the refresh cookie. One call at a time; concurrent callers share it. Returns null if there is no valid session. */
export function refreshSession(): Promise<Session | null> {
  refreshing ??= (async () => {
    try {
      const res = await send('/v1/auth/refresh', 'POST', undefined, null);
      if (!res.ok) {
        accessToken = null;
        return null;
      }
      const session = (await res.json()) as Session;
      accessToken = session.accessToken;
      return session;
    } catch {
      accessToken = null;
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/**
 * Call the API. With `auth`, sends the access token; on 401 refreshes once and
 * retries once, and if that fails clears the session and notifies the app.
 */
export async function api<T = void>(
  path: string,
  options: { method?: string; body?: unknown; auth?: boolean } = {},
): Promise<T> {
  const { method = 'GET', body, auth = false } = options;
  let res = await send(path, method, body, auth ? accessToken : null);
  if (auth && res.status === 401) {
    const session = await refreshSession();
    if (session) res = await send(path, method, body, session.accessToken);
    if (!session || res.status === 401) {
      accessToken = null;
      onSignedOut?.();
    }
  }
  if (!res.ok) throw await toApiError(res);
  if (res.status === 204 || res.status === 202) return undefined as T;
  return (await res.json()) as T;
}
