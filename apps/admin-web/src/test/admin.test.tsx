import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AuthProvider } from '@fleetos/web-kit';
import { App } from '../App';
import { operator, problem, server, session } from './server';

function renderApp(route: string) {
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>
        <AuthProvider client="admin">
          <App />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const CODES = Array.from({ length: 10 }, (_, i) => `RC-0000-000${i}`);

async function signInWithPassword() {
  const u = userEvent.setup();
  await u.type(await screen.findByLabelText('Email'), 'root@fleetos.test');
  await u.type(screen.getByLabelText('Password'), 'a long test passphrase');
  await u.click(screen.getByRole('button', { name: 'Sign in' }));
  return u;
}

/** Signed-in handlers shared by the data tests. */
function signedIn() {
  let refreshed = false;
  server.use(
    http.post('/v1/auth/refresh', () => {
      refreshed = true;
      return HttpResponse.json(session());
    }),
  );
  return () => refreshed;
}

describe('MFA setup', () => {
  it('shows the QR code and key, confirms, shows recovery codes once, then returns to sign in', async () => {
    let setupBody: unknown;
    let confirmBody: unknown;
    server.use(
      http.post('/v1/auth/login', () =>
        problem(401, 'MFA_SETUP_REQUIRED', 'Set up two-step sign-in', {
          mfaToken: 'mfa-1',
        }),
      ),
      http.post('/v1/auth/mfa/setup', async ({ request }) => {
        setupBody = await request.json();
        return HttpResponse.json({
          otpauthUri: 'otpauth://totp/FleetOS:root?secret=JBSWY3DPEHPK3PXP',
          secret: 'JBSWY3DPEHPK3PXP',
        });
      }),
      http.post('/v1/auth/mfa/confirm', async ({ request }) => {
        confirmBody = await request.json();
        return HttpResponse.json({ recoveryCodes: CODES });
      }),
    );
    renderApp('/sign-in');
    const u = await signInWithPassword();

    expect(await screen.findByAltText(/QR code/)).toHaveAttribute(
      'src',
      expect.stringMatching(/^data:image\/png/),
    );
    expect(screen.getByLabelText('Setup key')).toHaveValue('JBSWY3DPEHPK3PXP');
    expect(setupBody).toEqual({ mfaToken: 'mfa-1' });
    const code = screen.getByLabelText('6-digit code');
    expect(code).toHaveAttribute('autocomplete', 'one-time-code');
    expect(code).toHaveAttribute('inputmode', 'numeric');

    await u.type(code, '123456');
    await u.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(confirmBody).toEqual({ mfaToken: 'mfa-1', code: '123456' });

    expect(await screen.findByText('RC-0000-0003')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(10);
    const cont = screen.getByRole('button', { name: 'Continue' });
    expect(cont).toBeDisabled();
    await u.click(screen.getByLabelText('I have saved these'));
    await u.click(cont);

    expect(
      await screen.findByText(/Two-step sign-in is set up/),
    ).toBeInTheDocument();
    expect(screen.queryByText('RC-0000-0003')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
  });

  it('starts again when the mfaToken has expired', async () => {
    server.use(
      http.post('/v1/auth/login', () =>
        problem(401, 'MFA_SETUP_REQUIRED', 'Set up', { mfaToken: 'old' }),
      ),
      http.post('/v1/auth/mfa/setup', () =>
        HttpResponse.json({
          otpauthUri: 'otpauth://totp/x?secret=AB',
          secret: 'AB',
        }),
      ),
      http.post('/v1/auth/mfa/confirm', () =>
        problem(401, 'MFA_TOKEN_INVALID', 'Token invalid'),
      ),
    );
    renderApp('/sign-in');
    const u = await signInWithPassword();
    await u.type(await screen.findByLabelText('6-digit code'), '123456');
    await u.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText(/sign-in expired/)).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
  });
});

describe('MFA verify', () => {
  function mfaRequired() {
    server.use(
      http.post('/v1/auth/login', () =>
        problem(401, 'MFA_REQUIRED', 'Code needed', { mfaToken: 'mfa-2' }),
      ),
    );
  }

  it('signs in with a code and lands on operators', async () => {
    let body: unknown;
    mfaRequired();
    server.use(
      http.post('/v1/auth/mfa/verify', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(session());
      }),
      http.get('/v1/admin/operators', () =>
        HttpResponse.json({ items: [operator()] }),
      ),
    );
    renderApp('/sign-in');
    const u = await signInWithPassword();
    await u.type(await screen.findByLabelText('6-digit code'), '654321');
    await u.click(screen.getByRole('button', { name: 'Verify' }));
    expect(
      await screen.findByRole('heading', { name: 'Operators' }),
    ).toBeInTheDocument();
    expect(body).toEqual({ mfaToken: 'mfa-2', code: '654321' });
    expect(await screen.findByText('Demo Rentals')).toBeInTheDocument();
  });

  it('signs in with a recovery code', async () => {
    let body: unknown;
    mfaRequired();
    server.use(
      http.post('/v1/auth/mfa/verify', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(session());
      }),
      http.get('/v1/admin/operators', () => HttpResponse.json({ items: [] })),
    );
    renderApp('/sign-in');
    const u = await signInWithPassword();
    await u.click(
      await screen.findByRole('button', {
        name: 'Use a recovery code instead',
      }),
    );
    await u.type(screen.getByLabelText('Recovery code'), 'RC-0000-0001');
    await u.click(screen.getByRole('button', { name: 'Verify' }));
    expect(
      await screen.findByRole('heading', { name: 'Operators' }),
    ).toBeInTheDocument();
    expect(body).toEqual({ mfaToken: 'mfa-2', recoveryCode: 'RC-0000-0001' });
  });

  it('says so for a wrong code', async () => {
    mfaRequired();
    server.use(
      http.post('/v1/auth/mfa/verify', () =>
        problem(401, 'INVALID_MFA_CODE', 'Invalid code'),
      ),
    );
    renderApp('/sign-in');
    const u = await signInWithPassword();
    await u.type(await screen.findByLabelText('6-digit code'), '000000');
    await u.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That code is not right',
    );
  });

  it('asks for six digits before calling the API', async () => {
    mfaRequired();
    renderApp('/sign-in');
    const u = await signInWithPassword();
    await u.type(await screen.findByLabelText('6-digit code'), '12');
    await u.click(screen.getByRole('button', { name: 'Verify' }));
    expect(screen.getByText('Enter the 6-digit code.')).toBeInTheDocument();
  });

  it('restarts when the mfaToken expired, and explains a 429', async () => {
    mfaRequired();
    server.use(
      http.post('/v1/auth/mfa/verify', () =>
        problem(
          429,
          'SIGN_IN_BLOCKED',
          'Blocked',
          {},
          { 'Retry-After': '300' },
        ),
      ),
    );
    renderApp('/sign-in');
    const u = await signInWithPassword();
    await u.type(await screen.findByLabelText('6-digit code'), '111111');
    await u.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'try again in 5 minutes',
    );

    server.use(
      http.post('/v1/auth/mfa/verify', () =>
        problem(401, 'MFA_TOKEN_INVALID', 'Token invalid'),
      ),
    );
    await u.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findByText(/sign-in expired/)).toBeInTheDocument();
  });
});

describe('operators', () => {
  it('creates an operator and invites its first admin, sending operatorName', async () => {
    signedIn();
    let created: unknown;
    let invited: unknown;
    server.use(
      http.get('/v1/admin/operators', () => HttpResponse.json({ items: [] })),
      http.post('/v1/admin/operators', async ({ request }) => {
        created = await request.json();
        return HttpResponse.json(operator(), { status: 201 });
      }),
      http.get('/v1/admin/operators/op1', () => HttpResponse.json(operator())),
      http.post('/v1/admin/operators/op1/invitations', async ({ request }) => {
        invited = await request.json();
        return new HttpResponse(null, { status: 202 });
      }),
    );
    renderApp('/operators');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('link', { name: 'New operator' }));
    await u.type(await screen.findByLabelText('Company name'), 'Demo Rentals');
    await u.type(screen.getByLabelText('Contact email'), 'hello@demo.test');
    await u.type(screen.getByLabelText('Contact phone'), '+65 6000 0000');
    await u.click(screen.getByRole('button', { name: 'Create operator' }));
    expect(created).toEqual({
      name: 'Demo Rentals',
      contactEmail: 'hello@demo.test',
      contactPhone: '+65 6000 0000',
    });

    expect(
      await screen.findByRole('heading', { name: 'Demo Rentals' }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('INVITED').length).toBeGreaterThan(0);
    await u.type(screen.getByLabelText('Full name'), 'Ada Admin');
    await u.type(screen.getByLabelText('Email'), 'ada@demo.test');
    await u.click(screen.getByRole('button', { name: 'Send invitation' }));
    expect(
      await screen.findByText(/Invitation sent to ada@demo.test/),
    ).toBeInTheDocument();
    expect(invited).toEqual({
      email: 'ada@demo.test',
      fullName: 'Ada Admin',
      operatorName: 'Demo Rentals',
    });
  });
});

describe('categories', () => {
  it('adds and renames a category', async () => {
    signedIn();
    let items = [{ id: 'c1', name: 'Economy' }];
    let added: unknown;
    let renamed: unknown;
    server.use(
      http.get('/v1/admin/categories', () => HttpResponse.json({ items })),
      http.post('/v1/admin/categories', async ({ request }) => {
        added = await request.json();
        items = [...items, { id: 'c2', name: 'Convertible' }];
        return HttpResponse.json(items[1], { status: 201 });
      }),
      http.patch('/v1/admin/categories/c1', async ({ request }) => {
        renamed = await request.json();
        items = [{ id: 'c1', name: 'Budget' }, ...items.slice(1)];
        return HttpResponse.json(items[0]);
      }),
    );
    renderApp('/categories');
    const u = userEvent.setup();
    expect(await screen.findByText('Economy')).toBeInTheDocument();

    await u.type(screen.getByLabelText('Category name'), 'Convertible');
    await u.click(screen.getByRole('button', { name: 'Add category' }));
    expect(await screen.findByText('Convertible')).toBeInTheDocument();
    expect(added).toEqual({ name: 'Convertible' });

    await u.click(screen.getByRole('button', { name: 'Rename Economy' }));
    const input = screen.getByLabelText('New name for Economy');
    await u.clear(input);
    await u.type(input, 'Budget');
    await u.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Budget')).toBeInTheDocument();
    expect(renamed).toEqual({ name: 'Budget' });
  });
});

describe('idle sign-out', () => {
  it('returns to sign in with the 15 minute message when refresh fails', async () => {
    let refreshes = 0;
    server.use(
      http.post('/v1/auth/refresh', () => {
        refreshes += 1;
        return refreshes === 1
          ? HttpResponse.json(session())
          : problem(401, 'UNAUTHENTICATED', 'Sign in required');
      }),
      http.get('/v1/admin/operators', () =>
        problem(401, 'UNAUTHENTICATED', 'Sign in required'),
      ),
    );
    renderApp('/operators');
    expect(
      await screen.findByText('Signed out after 15 minutes without activity'),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByLabelText('Password')).toBeInTheDocument(),
    );
  });

  it('does not show that message after pressing Sign out', async () => {
    signedIn();
    server.use(
      http.get('/v1/admin/operators', () => HttpResponse.json({ items: [] })),
      http.post(
        '/v1/auth/logout',
        () => new HttpResponse(null, { status: 204 }),
      ),
    );
    renderApp('/operators');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(await screen.findByLabelText('Password')).toBeInTheDocument();
    expect(screen.queryByText(/15 minutes/)).not.toBeInTheDocument();
  });
});
