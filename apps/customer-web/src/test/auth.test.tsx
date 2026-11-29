import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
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

let providerCalls = 0;
beforeEach(() => {
  providerCalls = 0;
  server.use(
    http.get('/v1/auth/providers', () => {
      providerCalls += 1;
      return HttpResponse.json({ google: false });
    }),
  );
});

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
      await screen.findByRole('heading', { name: 'Sign in to FleetOS' }),
    ).toBeInTheDocument();
    expect(refreshes).toBe(2);
  });

  it('redirects a signed-out visitor from home to sign in', async () => {
    renderApp('/');
    expect(
      await screen.findByRole('heading', { name: 'Sign in to FleetOS' }),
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

describe('verify email', () => {
  it('shows the verified state with a Continue button inside the card', async () => {
    server.use(
      http.post(
        '/v1/auth/verify-email',
        () => new HttpResponse(null, { status: 204 }),
      ),
    );
    renderApp('/verify-email?token=abc');
    expect(
      await screen.findByRole('heading', { name: 'Email verified' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Continue' })).toHaveClass('btn');
  });

  it('shows why the link failed and a way back to sign in', async () => {
    server.use(
      http.post('/v1/auth/verify-email', () =>
        problem(400, 'TOKEN_INVALID', 'This link is invalid or has expired'),
      ),
    );
    renderApp('/verify-email?token=abc');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This link is invalid or has expired',
    );
    expect(screen.getByRole('link', { name: 'Go to sign in' })).toHaveAttribute(
      'href',
      '/sign-in',
    );
  });
});

describe('google sign-in', () => {
  it('hides the button when providers.google is false', async () => {
    renderApp('/sign-in');
    await screen.findByRole('heading', { name: 'Sign in to FleetOS' });
    await waitFor(() => expect(providerCalls).toBeGreaterThan(0));
    expect(screen.queryByText('Continue with Google')).not.toBeInTheDocument();
  });

  it('hides the button when the providers call fails', async () => {
    server.use(
      http.get('/v1/auth/providers', () => problem(500, 'INTERNAL', 'Oops')),
    );
    renderApp('/sign-in');
    await screen.findByRole('heading', { name: 'Sign in to FleetOS' });
    expect(screen.queryByText('Continue with Google')).not.toBeInTheDocument();
  });

  it('shows a link to the start route when providers.google is true', async () => {
    server.use(
      http.get('/v1/auth/providers', () => HttpResponse.json({ google: true })),
    );
    renderApp('/sign-in');
    const link = await screen.findByRole('link', {
      name: 'Continue with Google',
    });
    expect(link).toHaveAttribute('href', '/v1/auth/google/start?client=web');
  });

  it('is also on the register screen', async () => {
    server.use(
      http.get('/v1/auth/providers', () => HttpResponse.json({ google: true })),
    );
    renderApp('/register');
    expect(
      await screen.findByRole('link', { name: 'Continue with Google' }),
    ).toBeInTheDocument();
  });

  it.each([
    ['GOOGLE_FAILED', /Google sign-in did not work/],
    ['GOOGLE_EMAIL_UNVERIFIED', /has not verified that email/],
    ['ACCOUNT_SUSPENDED', /account is suspended/],
  ])('shows a message for ?error=%s', async (code, text) => {
    renderApp(`/sign-in?error=${code}`);
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });

  it('/auth/callback refreshes once and goes home', async () => {
    let refreshes = 0;
    server.use(
      http.post('/v1/auth/refresh', () => {
        refreshes += 1;
        return HttpResponse.json(session('g-tok'));
      }),
    );
    renderApp('/auth/callback');
    expect(
      await screen.findByRole('heading', { name: 'Ada Lovelace' }),
    ).toBeInTheDocument();
    expect(refreshes).toBe(1);
  });

  it('/auth/callback goes to sign in with GOOGLE_FAILED when refresh fails', async () => {
    renderApp('/auth/callback');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Google sign-in did not work/,
    );
  });
});

describe('password toggle', () => {
  it('switches the input type and aria-pressed', async () => {
    const u = userEvent.setup();
    renderApp('/sign-in');
    const password = await screen.findByLabelText('Password');
    const toggle = screen.getByRole('button', { name: 'Show password' });
    expect(password).toHaveAttribute('type', 'password');
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await u.click(toggle);
    expect(password).toHaveAttribute('type', 'text');
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await u.click(toggle);
    expect(password).toHaveAttribute('type', 'password');
  });
});
