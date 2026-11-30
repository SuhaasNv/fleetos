import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import { AuthProvider } from '@fleetos/web-kit';
import { deviceLabel } from '../api/sessions';
import { problem, server, session, sessionItem, user } from './server';

const FIREFOX_WIN =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0';

function renderHome() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function signedIn(emailVerified: boolean) {
  server.use(
    http.post('/v1/auth/refresh', () =>
      HttpResponse.json({
        ...session('tok'),
        user: { ...user, emailVerified },
      }),
    ),
  );
}

const twoSessions = () =>
  server.use(
    http.get('/v1/me/sessions', () =>
      HttpResponse.json({
        items: [
          sessionItem({ id: 'other', userAgent: FIREFOX_WIN, client: 'fleet' }),
          sessionItem({ id: 'cur', current: true }),
        ],
      }),
    ),
  );

describe('profile', () => {
  it('shows initials, name, email and the Verified pill', async () => {
    signedIn(true);
    renderHome();
    expect(await screen.findByText('Ada Lovelace')).toBeInTheDocument();
    expect(screen.getByText('AL')).toBeInTheDocument();
    expect(screen.getByText('ada@example.com')).toBeInTheDocument();
    expect(screen.getByText('Verified')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Resend link' }),
    ).not.toBeInTheDocument();
  });

  it('shows Not verified with Resend link, success and 429', async () => {
    signedIn(false);
    let calls = 0;
    server.use(
      http.post('/v1/auth/verify-email/resend', () => {
        calls += 1;
        return calls === 1
          ? new HttpResponse(null, { status: 202 })
          : HttpResponse.json(
              { title: 'Slow down', status: 429, code: 'RATE_LIMITED' },
              { status: 429, headers: { 'Retry-After': '120' } },
            );
      }),
    );
    const u = userEvent.setup();
    renderHome();
    expect(await screen.findByText('Not verified')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Resend link' }));
    expect(
      await screen.findByText(/Verification link sent/),
    ).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Resend link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many attempts, try again in 2 minutes',
    );
  });
});

describe('your sessions', () => {
  it('lists this device first with a device line, app, location and time', async () => {
    signedIn(true);
    twoSessions();
    renderHome();
    const list = await screen.findByRole('list');
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('Chrome on macOS');
    expect(rows[0]).toHaveTextContent('This device');
    expect(rows[0]).toHaveTextContent('5 minutes ago');
    expect(rows[0]).toHaveTextContent('203.0.113.x');
    expect(rows[1]).toHaveTextContent('Firefox on Windows');
    expect(rows[1]).toHaveTextContent('App: fleet');
    expect(
      within(rows[0] as HTMLElement).queryByRole('button'),
    ).not.toBeInTheDocument();
  });

  it('signs out one session after an inline confirm', async () => {
    signedIn(true);
    twoSessions();
    let deleted: string | null = null;
    server.use(
      http.delete('/v1/me/sessions/:id', ({ params }) => {
        deleted = String(params.id);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const u = userEvent.setup();
    renderHome();
    await u.click(
      await screen.findByRole('button', {
        name: 'Sign out Firefox on Windows',
      }),
    );
    await u.click(
      screen.getByRole('button', {
        name: 'Confirm sign out Firefox on Windows',
      }),
    );
    expect(await screen.findByRole('status')).toBeInTheDocument();
    expect(screen.queryByText('Firefox on Windows')).not.toBeInTheDocument();
    expect(deleted).toBe('other');
  });

  it('cancel keeps the session', async () => {
    signedIn(true);
    twoSessions();
    const u = userEvent.setup();
    renderHome();
    await u.click(
      await screen.findByRole('button', {
        name: 'Sign out Firefox on Windows',
      }),
    );
    await u.click(
      screen.getByRole('button', {
        name: 'Cancel sign out Firefox on Windows',
      }),
    );
    expect(screen.getByText('Firefox on Windows')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Sign out Firefox on Windows' }),
    ).toBeInTheDocument();
  });

  it('puts the row back and shows the error when the server fails', async () => {
    signedIn(true);
    twoSessions();
    server.use(
      http.delete('/v1/me/sessions/:id', () =>
        problem(500, 'INTERNAL', 'Something went wrong on our side'),
      ),
    );
    const u = userEvent.setup();
    renderHome();
    await u.click(
      await screen.findByRole('button', {
        name: 'Sign out Firefox on Windows',
      }),
    );
    await u.click(
      screen.getByRole('button', {
        name: 'Confirm sign out Firefox on Windows',
      }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Something went wrong on our side',
    );
    expect(screen.getByText('Firefox on Windows')).toBeInTheDocument();
  });

  it('signs out all other devices', async () => {
    signedIn(true);
    twoSessions();
    let query: string | null = null;
    server.use(
      http.delete('/v1/me/sessions', ({ request }) => {
        query = new URL(request.url).search;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const u = userEvent.setup();
    renderHome();
    await u.click(
      await screen.findByRole('button', {
        name: 'Sign out of all other devices',
      }),
    );
    await u.click(
      screen.getByRole('button', { name: 'Confirm sign out of all others' }),
    );
    expect(await screen.findByRole('status')).toBeInTheDocument();
    expect(screen.queryByText('Firefox on Windows')).not.toBeInTheDocument();
    expect(screen.getByText('Chrome on macOS')).toBeInTheDocument();
    expect(query).toBe('?scope=others');
  });

  it('hides the bulk button when there are no other sessions', async () => {
    signedIn(true);
    renderHome();
    expect(await screen.findByText('This device')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /all other devices/ }),
    ).not.toBeInTheDocument();
  });

  it('shows an error with retry when the list fails to load', async () => {
    signedIn(true);
    let calls = 0;
    server.use(
      http.get('/v1/me/sessions', () => {
        calls += 1;
        return calls === 1
          ? problem(500, 'INTERNAL', 'Could not load sessions')
          : HttpResponse.json({
              items: [sessionItem({ id: 'cur', current: true })],
            });
      }),
    );
    const u = userEvent.setup();
    renderHome();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not load sessions',
    );
    await u.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('This device')).toBeInTheDocument();
  });

  it('Sign out in the top bar ends the current session', async () => {
    signedIn(true);
    let loggedOut = false;
    server.use(
      http.post('/v1/auth/logout', () => {
        loggedOut = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const u = userEvent.setup();
    renderHome();
    await u.click(await screen.findByRole('button', { name: 'Sign out' }));
    expect(
      await screen.findByRole('heading', { name: 'Sign in to FleetOS' }),
    ).toBeInTheDocument();
    expect(loggedOut).toBe(true);
  });
});

describe('deviceLabel', () => {
  it('falls back to Unknown device', () => {
    expect(deviceLabel(null)).toBe('Unknown device');
    expect(deviceLabel('curl/8.0')).toBe('Unknown device');
    expect(deviceLabel(FIREFOX_WIN)).toBe('Firefox on Windows');
  });
});
