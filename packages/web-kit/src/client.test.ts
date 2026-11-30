import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  ApiError,
  api,
  clearToken,
  setSession,
  setSignedOutHandler,
  type Session,
} from './client';

const session = (accessToken: string): Session => ({
  accessToken,
  tokenType: 'Bearer',
  expiresIn: 900,
  user: {
    id: 'u1',
    email: 'ada@example.com',
    fullName: 'Ada Lovelace',
    emailVerified: true,
    roles: ['customer'],
  },
});

const unauthenticated = () =>
  HttpResponse.json(
    { title: 'Token expired', status: 401, code: 'UNAUTHENTICATED' },
    { status: 401 },
  );

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  clearToken();
  setSignedOutHandler(null);
});
afterAll(() => server.close());

describe('api client', () => {
  it('refreshes once on 401 and retries with the new token', async () => {
    let refreshes = 0;
    setSession(session('old'));
    server.use(
      http.post('/v1/auth/refresh', () => {
        refreshes += 1;
        return HttpResponse.json(session('new'));
      }),
      http.get('/v1/thing', ({ request }) =>
        request.headers.get('Authorization') === 'Bearer new'
          ? HttpResponse.json({ ok: true })
          : unauthenticated(),
      ),
    );
    await expect(api('/v1/thing', { auth: true })).resolves.toEqual({
      ok: true,
    });
    expect(refreshes).toBe(1);
  });

  it('signs out when the refresh fails', async () => {
    let signedOut = false;
    setSignedOutHandler(() => {
      signedOut = true;
    });
    server.use(
      http.post('/v1/auth/refresh', unauthenticated),
      http.get('/v1/thing', unauthenticated),
    );
    await expect(api('/v1/thing', { auth: true })).rejects.toBeInstanceOf(
      ApiError,
    );
    expect(signedOut).toBe(true);
  });

  it('turns problem details and Retry-After into an ApiError', async () => {
    server.use(
      http.post('/v1/thing', () =>
        HttpResponse.json(
          { title: 'Slow down', status: 429 },
          { status: 429, headers: { 'Retry-After': '120' } },
        ),
      ),
    );
    await expect(
      api('/v1/thing', { method: 'POST', body: {} }),
    ).rejects.toMatchObject({
      status: 429,
      message: 'Slow down',
      retryAfter: 120,
    });
  });
});
