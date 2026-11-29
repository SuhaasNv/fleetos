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
  http.get('/v1/auth/providers', () => HttpResponse.json({ google: false })),
);
