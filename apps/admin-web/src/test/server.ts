import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';

export const admin = {
  id: 'a1',
  email: 'root@fleetos.test',
  fullName: 'Root Admin',
  emailVerified: true,
  roles: ['PLATFORM_ADMIN'],
};

export const session = (accessToken = 'tok') => ({
  accessToken,
  tokenType: 'Bearer',
  expiresIn: 900,
  user: admin,
});

export const problem = (
  status: number,
  code: string,
  title: string,
  extra: Record<string, unknown> = {},
  headers: Record<string, string> = {},
) =>
  HttpResponse.json(
    { type: 'about:blank', title, status, code, errors: [], ...extra },
    { status, headers },
  );

export const operator = (over: Record<string, unknown> = {}) => ({
  id: 'op1',
  name: 'Demo Rentals',
  contactEmail: 'hello@demo.test',
  contactPhone: '+65 6000 0000',
  status: 'INVITED',
  createdAt: '2026-11-20T09:00:00Z',
  ...over,
});

/** Default: signed out. Tests override per case. */
export const server = setupServer(
  http.post('/v1/auth/refresh', () =>
    problem(401, 'UNAUTHENTICATED', 'Sign in required'),
  ),
);
