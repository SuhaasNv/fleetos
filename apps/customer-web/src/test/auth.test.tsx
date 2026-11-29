import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import { AuthProvider } from '../api/auth';
import { problem, server, session } from './server';

function renderApp(route: string) {
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const VALID_PASSWORD = 'correct horse battery staple';

describe('register', () => {
  async function fillAndSubmit() {
    const u = userEvent.setup();
    await u.type(await screen.findByLabelText('Full name'), 'Ada Lovelace');
    await u.type(screen.getByLabelText('Email'), 'ada@example.com');
    await u.type(screen.getByLabelText('Password'), VALID_PASSWORD);
    await u.click(screen.getByLabelText('I accept the terms'));
    await u.click(screen.getByRole('button', { name: 'Create account' }));
  }

  it('shows the 15 to 128 character rule up front', async () => {
    renderApp('/register');
    expect(
      await screen.findByText('15 to 128 characters.'),
    ).toBeInTheDocument();
  });

  it('goes to "check your email" on success', async () => {
    let body: unknown;
    server.use(
      http.post('/v1/auth/register', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ id: 'u1' }, { status: 201 });
      }),
    );
    renderApp('/register');
    await fillAndSubmit();
    expect(
      await screen.findByRole('heading', { name: 'Check your email' }),
    ).toBeInTheDocument();
    expect(screen.getByText('ada@example.com')).toBeInTheDocument();
    expect(body).toEqual({
      fullName: 'Ada Lovelace',
      email: 'ada@example.com',
      password: VALID_PASSWORD,
      acceptTerms: true,
    });
  });

  it('shows the title on 409 EMAIL_TAKEN', async () => {
    server.use(
      http.post('/v1/auth/register', () =>
        problem(
          409,
          'EMAIL_TAKEN',
          'An account with this email already exists',
        ),
      ),
    );
    renderApp('/register');
    await fillAndSubmit();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'An account with this email already exists',
    );
  });

  it('shows 422 field errors next to their fields', async () => {
    server.use(
      http.post('/v1/auth/register', () =>
        problem(422, 'VALIDATION_FAILED', 'Check the highlighted fields', [
          {
            field: 'password',
            code: 'PASSWORD_COMMON',
            message: 'This password is too common',
          },
        ]),
      ),
    );
    renderApp('/register');
    await fillAndSubmit();
    const password = await screen.findByLabelText('Password');
    expect(password).toHaveAccessibleDescription(/This password is too common/);
    expect(password).toHaveAttribute('aria-invalid', 'true');
  });

  it('shows the Retry-After wait on 429', async () => {
    server.use(
      http.post('/v1/auth/register', () =>
        HttpResponse.json(
          { title: 'Slow down', status: 429, code: 'RATE_LIMITED' },
          { status: 429, headers: { 'Retry-After': '600' } },
        ),
      ),
    );
    renderApp('/register');
    await fillAndSubmit();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many attempts, try again in 10 minutes',
    );
  });
});

describe('sign in', () => {
  it('keeps the token in memory only and shows home', async () => {
    let loginBody: unknown;
    let resendAuth: string | null = null;
    server.use(
      http.post('/v1/auth/login', async ({ request }) => {
        loginBody = await request.json();
        return HttpResponse.json(session('tok-1'));
      }),
      http.post('/v1/auth/verify-email/resend', ({ request }) => {
        resendAuth = request.headers.get('Authorization');
        return new HttpResponse(null, { status: 202 });
      }),
    );
    const u = userEvent.setup();
    renderApp('/sign-in');
    await u.type(await screen.findByLabelText('Email'), 'ada@example.com');
    await u.type(screen.getByLabelText('Password'), VALID_PASSWORD);
    await u.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(
      await screen.findByRole('heading', { name: 'Ada Lovelace' }),
    ).toBeInTheDocument();
    expect(screen.getByText('ada@example.com')).toBeInTheDocument();
    expect(screen.getByText('Not verified')).toBeInTheDocument();
    expect(loginBody).toMatchObject({
      email: 'ada@example.com',
      client: 'web',
    });
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);

    await u.click(screen.getByRole('button', { name: 'Resend link' }));
    expect(
      await screen.findByText(/Verification link sent/),
    ).toBeInTheDocument();
    expect(resendAuth).toBe('Bearer tok-1');
  });
});

describe('session handling', () => {
  it('refreshes once on 401 and retries the call', async () => {
    let refreshes = 0;
    const resendAuth: Array<string | null> = [];
    server.use(
      http.post('/v1/auth/refresh', () => {
        refreshes += 1;
        return HttpResponse.json(session(refreshes === 1 ? 'old' : 'new'));
      }),
      http.post('/v1/auth/verify-email/resend', ({ request }) => {
        const auth = request.headers.get('Authorization');
        resendAuth.push(auth);
        return auth === 'Bearer new'
          ? new HttpResponse(null, { status: 202 })
          : problem(401, 'UNAUTHENTICATED', 'Token expired');
      }),
    );
    renderApp('/');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Resend link' }));
    expect(
      await screen.findByText(/Verification link sent/),
    ).toBeInTheDocument();
    expect(refreshes).toBe(2); // one at start-up, one after the 401
    expect(resendAuth).toEqual(['Bearer old', 'Bearer new']);
  });

  it('sends the user to sign in when the refresh fails', async () => {
    let refreshes = 0;
    server.use(
      http.post('/v1/auth/refresh', () => {
        refreshes += 1;
        return refreshes === 1
          ? HttpResponse.json(session('old'))
          : problem(401, 'UNAUTHENTICATED', 'Sign in required');
      }),
      http.post('/v1/auth/verify-email/resend', () =>
        problem(401, 'UNAUTHENTICATED', 'Token expired'),
      ),
    );
    renderApp('/');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Resend link' }));
    expect(
      await screen.findByRole('heading', { name: 'Sign in' }),
    ).toBeInTheDocument();
    expect(refreshes).toBe(2);
  });

  it('redirects a signed-out visitor from home to sign in', async () => {
    renderApp('/');
    expect(
      await screen.findByRole('heading', { name: 'Sign in' }),
    ).toBeInTheDocument();
  });
});

describe('password reset', () => {
  it('shows the error for an expired token', async () => {
    server.use(
      http.post('/v1/auth/password/reset', () =>
        problem(
          400,
          'TOKEN_INVALID',
          'This link has expired or was already used',
        ),
      ),
    );
    const u = userEvent.setup();
    renderApp('/reset-password?token=abc');
    await u.type(await screen.findByLabelText('New password'), VALID_PASSWORD);
    await u.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This link has expired or was already used',
    );
  });
});
