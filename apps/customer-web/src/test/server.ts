import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';

export const user = {
  id: 'u1',
  email: 'ada@example.com',
  fullName: 'Ada Lovelace',
  emailVerified: false,
  roles: ['customer'],
};

export const session = (accessToken: string) => ({
  accessToken,
  tokenType: 'Bearer',
  expiresIn: 900,
  user,
});

export const sessionItem = (over: Record<string, unknown> = {}) => ({
  id: 's1',
  current: false,
  client: 'web',
  userAgent:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  ipPrefix: '203.0.113.x',
  createdAt: '2026-11-29T10:00:00Z',
  lastUsedAt: new Date(Date.now() - 5 * 60_000).toISOString(),
  ...over,
});

export const problem = (
  status: number,
  code: string,
  title: string,
  errors: unknown[] = [],
) =>
  HttpResponse.json(
    { type: 'about:blank', title, status, code, errors },
    { status },
  );

/** Default: signed out. Tests override per case. */
export const server = setupServer(
  http.post('/v1/auth/refresh', () =>
    problem(401, 'UNAUTHENTICATED', 'Sign in required'),
  ),
  http.get('/v1/me/sessions', () =>
    HttpResponse.json({ items: [sessionItem({ id: 's-cur', current: true })] }),
  ),
  http.get('/v1/auth/providers', () => HttpResponse.json({ google: false })),
);
