import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AuthProvider } from '@fleetos/web-kit';
import { App } from '../App';
import { corolla, problem, server, session, signedIn } from './server';

function renderApp(route: string, role?: 'OPERATOR_ADMIN' | 'OPERATOR_STAFF') {
  if (role) server.use(signedIn(role));
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>
        <AuthProvider client="fleet">
          <App />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const etagged = (body: object) =>
  HttpResponse.json(body, { headers: { ETag: '"v1"' } });

describe('accept invitation', () => {
  const preview = http.get('/v1/auth/invitations/:token', () =>
    HttpResponse.json({
      operatorName: 'Demo Rentals',
      role: 'OPERATOR_ADMIN',
      email: 'new@demo.example',
      expiresAt: '2026-12-03T00:00:00Z',
    }),
  );

  it('creates a new account and sends the person to sign in', async () => {
    let body: unknown;
    server.use(
      preview,
      http.post('/v1/auth/invitations/accept', async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderApp('/accept-invitation?token=abc123');
    const u = userEvent.setup();
    expect(
      await screen.findByRole('heading', {
        name: 'Join Demo Rentals as operator admin',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('15 to 128 characters.')).toBeInTheDocument();
    await u.type(screen.getByLabelText('Full name'), 'Nia Tan');
    await u.type(screen.getByLabelText('Password'), 'short');
    await u.click(screen.getByRole('button', { name: 'Accept invitation' }));
    expect(
      await screen.findByText('Use 15 to 128 characters.'),
    ).toBeInTheDocument();
    expect(body).toBeUndefined();

    await u.clear(screen.getByLabelText('Password'));
    await u.type(
      screen.getByLabelText('Password'),
      'correct horse battery staple',
    );
    await u.click(screen.getByRole('button', { name: 'Accept invitation' }));
    expect(
      await screen.findByText('Invitation accepted. Sign in to continue.'),
    ).toBeInTheDocument();
    expect(body).toEqual({
      token: 'abc123',
      fullName: 'Nia Tan',
      password: 'correct horse battery staple',
    });
  });

  it('explains an invalid link', async () => {
    server.use(
      http.get('/v1/auth/invitations/:token', () =>
        problem(404, 'NOT_FOUND', 'Not found'),
      ),
    );
    renderApp('/accept-invitation?token=bad');
    expect(
      await screen.findByRole('heading', {
        name: 'This invitation link is not valid',
      }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
  });
});

describe('sign in', () => {
  it('routes to the vehicles list', async () => {
    server.use(
      http.post('/v1/auth/login', () =>
        HttpResponse.json(session('OPERATOR_ADMIN')),
      ),
    );
    renderApp('/sign-in');
    const u = userEvent.setup();
    await u.type(await screen.findByLabelText('Email'), 'ada@demo.example');
    await u.type(
      screen.getByLabelText('Password'),
      'correct horse battery staple',
    );
    await u.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(
      await screen.findByRole('heading', { name: 'Vehicles' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText('Toyota Corolla Altis 2023'),
    ).toBeInTheDocument();
    expect(screen.getByText('Demo Rentals')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Staff' })).toBeInTheDocument();
  });
});

describe('vehicles', () => {
  it('creates a vehicle with the rate in minor units and reports a taken registration', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    server.use(
      http.post('/v1/fleet/vehicles', async ({ request }) => {
        bodies.push((await request.json()) as Record<string, unknown>);
        if (bodies.length === 1) {
          return problem(
            409,
            'REGISTRATION_TAKEN',
            'Registration number is taken',
          );
        }
        return HttpResponse.json({ ...corolla, id: 'v9' }, { status: 201 });
      }),
    );
    renderApp('/vehicles/new', 'OPERATOR_ADMIN');
    const u = userEvent.setup();
    await u.type(
      await screen.findByLabelText('Registration number'),
      'sgx 1234 a',
    );
    await u.type(screen.getByLabelText('Make'), 'Toyota');
    await u.type(screen.getByLabelText('Model'), 'Corolla Altis');
    await u.type(screen.getByLabelText('Year'), '2023');
    await u.selectOptions(await screen.findByLabelText('Category'), 'Economy');
    await u.selectOptions(screen.getByLabelText('Location'), 'Changi Airport');
    await u.type(screen.getByLabelText('Daily rate (SGD)'), '120.50');
    await u.click(screen.getByRole('button', { name: 'Add vehicle' }));

    expect(
      await screen.findByText(
        'This registration number is already registered on FleetOS.',
      ),
    ).toBeInTheDocument();
    expect(bodies[0]).toMatchObject({
      registrationNumber: 'sgx 1234 a',
      dailyRate: { amountMinor: 12050, currency: 'SGD' },
      categoryId: 'c1',
      locationId: 'l1',
    });

    await u.clear(screen.getByLabelText('Registration number'));
    await u.type(screen.getByLabelText('Registration number'), 'SGX9999Z');
    await u.click(screen.getByRole('button', { name: 'Add vehicle' }));
    expect(
      await screen.findByRole('heading', { name: 'Toyota Corolla Altis 2023' }),
    ).toBeInTheDocument();
  });

  it('refuses to list without a cover photo, then lists once one is chosen', async () => {
    const vehicle = {
      ...corolla,
      photos: [{ id: 'p1', key: 'k1', position: 0, isCover: false }],
    };
    server.use(
      http.get('/v1/fleet/vehicles/:id', () => etagged(vehicle)),
      http.post('/v1/fleet/vehicles/:id/listing', () => {
        if (!vehicle.photos.some((p) => p.isCover)) {
          return problem(422, 'LISTING_INCOMPLETE', 'Listing is incomplete', [
            {
              field: 'photos',
              code: 'COVER_REQUIRED',
              message: 'Choose a cover photo.',
            },
          ]);
        }
        vehicle.listed = true;
        return HttpResponse.json(vehicle);
      }),
      http.patch(
        '/v1/fleet/vehicles/:id/photos/:photoId',
        async ({ request }) => {
          const body = (await request.json()) as { isCover?: boolean };
          if (vehicle.photos[0] && body.isCover)
            vehicle.photos[0].isCover = true;
          return HttpResponse.json(vehicle.photos[0]);
        },
      ),
    );
    renderApp('/vehicles/v1', 'OPERATOR_ADMIN');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'List vehicle' }));
    expect(
      await screen.findByText('Choose a cover photo.'),
    ).toBeInTheDocument();

    await u.click(screen.getByRole('button', { name: 'Make cover' }));
    expect(await screen.findByText('Cover')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'List vehicle' }));
    expect(
      await screen.findByRole('button', { name: 'Unlist vehicle' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Choose a cover photo.')).not.toBeInTheDocument();
  });

  it('shows the photo limits and rejects a file over 5 MB before uploading', async () => {
    let uploads = 0;
    server.use(
      http.post('/v1/fleet/vehicles/:id/photos', () => {
        uploads += 1;
        return new HttpResponse(null, { status: 201 });
      }),
    );
    renderApp('/vehicles/v1', 'OPERATOR_ADMIN');
    expect(
      await screen.findByText(/Up to 5 MB per photo and 10 photos per vehicle/),
    ).toBeInTheDocument();
    const big = new File([new ArrayBuffer(5 * 1024 * 1024 + 1)], 'big.jpg', {
      type: 'image/jpeg',
    });
    await userEvent.setup().upload(screen.getByLabelText('Add photos'), big);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'big.jpg is larger than 5 MB.',
    );
    expect(uploads).toBe(0);
  });

  it('uploads a photo that is within the limit', async () => {
    let uploads = 0;
    server.use(
      http.post('/v1/fleet/vehicles/:id/photos', () => {
        uploads += 1;
        return new HttpResponse(null, { status: 201 });
      }),
    );
    renderApp('/vehicles/v1', 'OPERATOR_ADMIN');
    const small = new File(['x'], 'ok.jpg', { type: 'image/jpeg' });
    await userEvent
      .setup()
      .upload(await screen.findByLabelText('Add photos'), small);
    await waitFor(() => expect(uploads).toBe(1));
  });

  it('asks for confirmation before retiring and says it cannot be undone', async () => {
    let status: unknown;
    server.use(
      http.put('/v1/fleet/vehicles/:id/status', async ({ request }) => {
        status = await request.json();
        return HttpResponse.json({ ...corolla, status: 'RETIRED' });
      }),
    );
    renderApp('/vehicles/v1', 'OPERATOR_ADMIN');
    const u = userEvent.setup();
    await u.click(
      await screen.findByRole('button', { name: 'Retire vehicle' }),
    );
    expect(screen.getByText(/cannot be undone/)).toBeInTheDocument();
    expect(status).toBeUndefined();
    await u.click(screen.getByRole('button', { name: 'Retire this vehicle' }));
    await waitFor(() => expect(status).toEqual({ status: 'RETIRED' }));
  });

  it('shows a plain message when a maintenance window overlaps', async () => {
    let body: { startsAt?: string; endsAt?: string } = {};
    server.use(
      http.post('/v1/fleet/vehicles/:id/maintenance', async ({ request }) => {
        body = (await request.json()) as typeof body;
        return problem(409, 'MAINTENANCE_OVERLAP', 'Overlap');
      }),
    );
    renderApp('/vehicles/v1', 'OPERATOR_ADMIN');
    expect(
      await screen.findByText(/Times are in Asia\/Singapore/),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Start (Asia/Singapore)'), {
      target: { value: '2026-12-10T09:00' },
    });
    fireEvent.change(screen.getByLabelText('End (Asia/Singapore)'), {
      target: { value: '2026-12-10T17:00' },
    });
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Schedule' }));
    expect(
      await screen.findByText(/overlaps another maintenance window/),
    ).toBeInTheDocument();
    expect(body.startsAt).toBe('2026-12-10T01:00:00.000Z');
    expect(body.endsAt).toBe('2026-12-10T09:00:00.000Z');
  });
});

describe('locations', () => {
  it('rejects opening hours where opening is not before closing', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    server.use(
      http.post('/v1/fleet/locations', async ({ request }) => {
        bodies.push((await request.json()) as Record<string, unknown>);
        return HttpResponse.json({ id: 'l9' }, { status: 201 });
      }),
    );
    renderApp('/locations/new', 'OPERATOR_ADMIN');
    const u = userEvent.setup();
    await u.type(await screen.findByLabelText('Name'), 'Jurong');
    await u.type(screen.getByLabelText('Address'), '1 Jurong Gateway');
    await u.type(screen.getByLabelText('Latitude'), '1.333');
    await u.type(screen.getByLabelText('Longitude'), '103.74');
    expect(screen.getByLabelText('Time zone')).toHaveValue('Asia/Singapore');
    fireEvent.change(screen.getByLabelText('Monday opens'), {
      target: { value: '20:00' },
    });
    fireEvent.change(screen.getByLabelText('Monday closes'), {
      target: { value: '08:00' },
    });
    await u.click(screen.getByRole('button', { name: 'Add location' }));
    expect(
      await screen.findByText(
        'Monday: opening time must be before closing time.',
      ),
    ).toBeInTheDocument();
    expect(bodies).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('Monday opens'), {
      target: { value: '08:00' },
    });
    fireEvent.change(screen.getByLabelText('Monday closes'), {
      target: { value: '20:00' },
    });
    await u.click(screen.getByRole('button', { name: 'Add location' }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({
      timezone: 'Asia/Singapore',
      latitude: 1.333,
      openingHours: { mon: [{ open: '08:00', close: '20:00' }], sat: [] },
    });
  });
});

describe('staff', () => {
  it('invites staff to chosen locations', async () => {
    let body: unknown;
    server.use(
      http.post('/v1/fleet/staff/invitations', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({}, { status: 201 });
      }),
    );
    renderApp('/staff', 'OPERATOR_ADMIN');
    const u = userEvent.setup();
    await u.type(await screen.findByLabelText('Email'), 'sam@demo.example');
    await u.type(screen.getByLabelText('Full name'), 'Sam Lee');
    await u.click(screen.getByRole('button', { name: 'Send invitation' }));
    expect(
      await screen.findByText('Choose at least one location.'),
    ).toBeInTheDocument();
    expect(body).toBeUndefined();
    await u.click(screen.getByLabelText('Orchard'));
    await u.click(screen.getByRole('button', { name: 'Send invitation' }));
    expect(
      await screen.findByText('Invitation sent to sam@demo.example.'),
    ).toBeInTheDocument();
    expect(body).toEqual({
      email: 'sam@demo.example',
      fullName: 'Sam Lee',
      locationIds: ['l2'],
    });
  });
});

describe('staff users are read-only', () => {
  it('shows no create or edit controls', async () => {
    renderApp('/vehicles', 'OPERATOR_STAFF');
    expect(
      await screen.findByText('Toyota Corolla Altis 2023'),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Add vehicle' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: 'Staff' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Company' })).toBeInTheDocument();
  });

  it('shows a vehicle without any controls', async () => {
    renderApp('/vehicles/v1', 'OPERATOR_STAFF');
    expect(
      await screen.findByRole('heading', { name: 'Toyota Corolla Altis 2023' }),
    ).toBeInTheDocument();
    for (const name of [
      'Edit details',
      'List vehicle',
      'Retire vehicle',
      'Add photos',
      'Schedule',
    ]) {
      expect(screen.queryByText(name)).not.toBeInTheDocument();
    }
  });

  it('shows locations and company without edit buttons, and Staff redirects away', async () => {
    renderApp('/locations', 'OPERATOR_STAFF');
    expect(await screen.findByText('Changi Airport')).toBeInTheDocument();
    expect(screen.queryByText('Add location')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /^Edit/ }),
    ).not.toBeInTheDocument();
  });

  it('redirects the staff page to vehicles', async () => {
    renderApp('/staff', 'OPERATOR_STAFF');
    expect(
      await screen.findByRole('heading', { name: 'Vehicles' }),
    ).toBeInTheDocument();
  });

  it('shows the company profile as plain text', async () => {
    renderApp('/company', 'OPERATOR_STAFF');
    expect(await screen.findByText('hello@demo.example')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Save changes' }),
    ).not.toBeInTheDocument();
  });
});

describe('concurrent edits', () => {
  it('sends If-Match and shows a plain message on 412', async () => {
    let ifMatch: string | null = null;
    server.use(
      http.patch('/v1/fleet/operator', ({ request }) => {
        ifMatch = request.headers.get('If-Match');
        return problem(412, 'PRECONDITION_FAILED', 'Precondition failed');
      }),
    );
    renderApp('/company', 'OPERATOR_ADMIN');
    const u = userEvent.setup();
    const name = await screen.findByLabelText('Company name');
    await u.clear(name);
    await u.type(name, 'Demo Rentals Pte');
    await u.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(
      await screen.findByText('Someone else changed this; reload.'),
    ).toBeInTheDocument();
    expect(ifMatch).toBe('"v1"');
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
  });
});
