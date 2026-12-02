import { createHmac } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  expect,
  request,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';

/**
 * End-to-end smoke test against the real services (gateway, identity, notification, fleet),
 * PostgreSQL, Redis and Mailpit. Most steps drive the API; the customer sign-in screen and the
 * fleet vehicle page run in a browser. The stack must be running: `pnpm e2e:up`, then `pnpm e2e`.
 */

const GATEWAY = process.env.E2E_GATEWAY_URL ?? 'http://localhost:4000';
const MAILPIT = process.env.E2E_MAILPIT_URL ?? 'http://localhost:8025';
const CUSTOMER_WEB = 'http://localhost:5173';
const FLEET_WEB = 'http://localhost:5174';
const IDENTITY_DB =
  process.env.E2E_IDENTITY_DATABASE_URL ??
  'postgresql://identity:local-only-identity@127.0.0.1:5432/identity_db';
const ROOT = resolve(__dirname, '../..');

const T = Date.now();
const ADMIN = `ops.${T}@example.test`;
const CUSTOMER = `customer.${T}@example.test`;
const OWNER = `owner.${T}@example.test`;
const STAFF = `staff.${T}@example.test`;
const OTHER = `other.${T}@example.test`;
const PW = {
  customer: 'lemon orbit canyon velvet',
  admin: 'ops admin passphrase here',
  owner: 'owner long passphrase ok',
  staff: 'staff long passphrase ok',
  other: 'other long passphrase ok',
};
const PLATE = `SGE${T % 10000}A`;

interface Reply<T> {
  status: number;
  body: T;
  setCookie: string[];
}
interface CallOptions {
  token?: string;
  data?: unknown;
  multipart?: Record<
    string,
    { name: string; mimeType: string; buffer: Buffer }
  >;
  cookie?: string;
}
interface Session {
  accessToken: string;
  user: { email: string; roles: string[] };
}
interface Problem {
  code?: string;
  mfaToken?: string;
  errors?: { field?: string }[];
}
interface Item {
  id: string;
  registrationNumber?: string;
  key?: string;
  status?: string;
  listed?: boolean;
}

let api: APIRequestContext;

async function call<T = Problem>(
  method: string,
  path: string,
  options: CallOptions = {},
): Promise<Reply<T>> {
  const headers: Record<string, string> = {};
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (options.cookie) headers.cookie = options.cookie;
  const res = await api.fetch(path, {
    method,
    headers,
    data: options.data,
    multipart: options.multipart,
  });
  const text = await res.text();
  return {
    status: res.status(),
    body: (/^[{[]/.test(text) ? JSON.parse(text) : text) as T,
    setCookie: res
      .headersArray()
      .filter((h) => h.name.toLowerCase() === 'set-cookie')
      .map((h) => h.value),
  };
}

/** Waits for the Mailpit message to `to` whose text contains `part`; returns the `token=` value. */
async function mailToken(to: string, part: string): Promise<string> {
  for (let i = 0; i < 30; i++) {
    const list = (await (await fetch(`${MAILPIT}/api/v1/messages`)).json()) as {
      messages: { ID: string; To: { Address: string }[] }[];
    };
    for (const m of list.messages) {
      if (m.To[0]?.Address.toLowerCase() !== to) continue;
      const { Text } = (await (
        await fetch(`${MAILPIT}/api/v1/message/${m.ID}`)
      ).json()) as { Text: string };
      const token = Text.includes(part)
        ? /token=([A-Za-z0-9_-]+)/.exec(Text)?.[1]
        : undefined;
      if (token) return token;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`no "${part}" email for ${to}`);
}

/** RFC 6238 code (SHA-1, 6 digits, 30 s) from a base32 secret. */
function totp(secret: string): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const c of secret.replace(/=+$/, '').toUpperCase())
    bits += alphabet.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from(
    (bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)),
  );
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const h = createHmac('sha1', key).update(counter).digest();
  const o = (h[h.length - 1] ?? 0) & 15;
  const n = h.readUInt32BE(o) & 0x7fffffff;
  return String(n % 1_000_000).padStart(6, '0');
}

async function login(email: string, password: string, client: string) {
  return call<Session & Problem>('POST', '/v1/auth/login', {
    data: { email, password, client },
  });
}

async function invite(
  token: string,
  path: string,
  email: string,
  fullName: string,
  extra: Record<string, unknown>,
  password: string,
): Promise<void> {
  const sent = await call('POST', path, {
    token,
    data: { email, fullName, operatorName: 'Demo Rentals', ...extra },
  });
  expect(sent.status).toBe(201);
  const accepted = await call('POST', '/v1/auth/invitations/accept', {
    data: {
      token: await mailToken(email, 'accept-invitation'),
      fullName,
      password,
    },
  });
  expect(accepted.status).toBeLessThan(300);
}

/** Lets the web apps (whose dev proxy points at port 4000) reach a gateway on another port. */
async function useGateway(page: Page): Promise<void> {
  if (GATEWAY === 'http://localhost:4000') return;
  await page.route('**/v1/**', (route) => {
    const { pathname, search } = new URL(route.request().url());
    return route.continue({ url: `${GATEWAY}${pathname}${search}` });
  });
}

const state = {
  adminToken: '',
  operatorId: '',
  ownerToken: '',
  staffToken: '',
  otherToken: '',
  loc: [] as string[],
  vehicleId: '',
  photoIds: [] as string[],
};

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  api = await request.newContext({ baseURL: GATEWAY });
});
test.afterAll(async () => {
  await api.dispose();
});

test('customer registers, verifies by email, signs in, refreshes and signs out', async () => {
  const reg = await call('POST', '/v1/auth/register', {
    data: {
      email: CUSTOMER,
      password: PW.customer,
      fullName: 'Casey Customer',
      acceptTerms: true,
    },
  });
  expect(reg.status).toBeLessThan(300);
  const verify = await call('POST', '/v1/auth/verify-email', {
    data: { token: await mailToken(CUSTOMER, 'verify-email') },
  });
  expect(verify.status).toBeLessThan(300);

  const session = await login(CUSTOMER, PW.customer, 'web');
  expect(session.status).toBe(200);
  expect(session.body.user.email).toBe(CUSTOMER);
  const cookie = session.setCookie
    .map((c) => c.split(';')[0])
    .find((c) => c?.startsWith('fos_rt_web='));
  expect(cookie).toBeTruthy();

  const refreshed = await call<Session>('POST', '/v1/auth/refresh', { cookie });
  expect(refreshed.status).toBe(200);
  expect(refreshed.body.accessToken).toBeTruthy();

  const out = await call('POST', '/v1/auth/logout', {
    token: refreshed.body.accessToken,
  });
  expect(out.status).toBe(204);
  // The session is gone: its newest refresh cookie no longer works.
  const rotated = refreshed.setCookie
    .map((c) => c.split(';')[0])
    .find((c) => c?.startsWith('fos_rt_web='));
  const afterLogout = await call('POST', '/v1/auth/refresh', {
    cookie: rotated,
  });
  expect(afterLogout.status).toBe(401);
});

test('customer sign-in screen in the browser', async ({ page }) => {
  await useGateway(page);
  await page.goto(`${CUSTOMER_WEB}/sign-in`);
  await page.getByLabel('Email').fill(CUSTOMER);
  await page.getByLabel('Password', { exact: true }).fill(PW.customer);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(
    page.getByRole('heading', { name: 'Your account' }),
  ).toBeVisible();
  await expect(page.getByText(CUSTOMER)).toBeVisible();
});

test('platform admin: created by script, password reset, TOTP setup and verify', async () => {
  execFileSync(
    'pnpm',
    [
      '--filter',
      '@fleetos/identity-service',
      'admin:create',
      '--email',
      ADMIN,
      '--name',
      'Ops Admin',
    ],
    { cwd: ROOT, env: { ...process.env, DATABASE_URL: IDENTITY_DB } },
  );
  await call('POST', '/v1/auth/password/forgot', { data: { email: ADMIN } });
  const reset = await call('POST', '/v1/auth/password/reset', {
    data: {
      token: await mailToken(ADMIN, 'reset-password'),
      newPassword: PW.admin,
    },
  });
  expect(reset.status).toBeLessThan(300);

  let attempt = await login(ADMIN, PW.admin, 'admin');
  expect(attempt.body.code).toBe('MFA_SETUP_REQUIRED');
  const setup = await call<{ secret: string }>('POST', '/v1/auth/mfa/setup', {
    data: { mfaToken: attempt.body.mfaToken },
  });
  expect(setup.status).toBe(200);
  const secret = setup.body.secret;
  const confirm = await call('POST', '/v1/auth/mfa/confirm', {
    data: { mfaToken: attempt.body.mfaToken, code: totp(secret) },
  });
  expect(confirm.status).toBeLessThan(300);

  // A code is accepted once: wait for the next 30 s window before signing in with it.
  await new Promise((r) => setTimeout(r, 31_000 - (Date.now() % 30_000)));
  attempt = await login(ADMIN, PW.admin, 'admin');
  expect(attempt.body.code).toBe('MFA_REQUIRED');
  const verified = await call<Session>('POST', '/v1/auth/mfa/verify', {
    data: { mfaToken: attempt.body.mfaToken, code: totp(secret) },
  });
  expect(verified.status).toBe(200);
  state.adminToken = verified.body.accessToken;
});

test('admin creates an operator and invites its first admin; the invitation is accepted', async () => {
  const op = await call<Item>('POST', '/v1/admin/operators', {
    token: state.adminToken,
    data: {
      name: 'Demo Rentals',
      contactEmail: 'hello@demo.test',
      contactPhone: '+65 6000 0000',
    },
  });
  expect(op.status).toBe(201);
  state.operatorId = op.body.id;

  const sent = await call(
    'POST',
    `/v1/admin/operators/${op.body.id}/invitations`,
    {
      token: state.adminToken,
      data: {
        email: OWNER,
        fullName: 'Nia Owner',
        operatorName: 'Demo Rentals',
      },
    },
  );
  expect(sent.status).toBe(201);
  const token = await mailToken(OWNER, 'accept-invitation');
  const preview = await call<{ operatorName: string }>(
    'GET',
    `/v1/auth/invitations/${token}`,
  );
  expect(preview.body.operatorName).toBe('Demo Rentals');
  const accept = { token, fullName: 'Nia Owner', password: PW.owner };
  expect(
    (await call('POST', '/v1/auth/invitations/accept', { data: accept }))
      .status,
  ).toBeLessThan(300);
  // single use
  expect(
    (await call('POST', '/v1/auth/invitations/accept', { data: accept }))
      .status,
  ).toBeGreaterThanOrEqual(400);

  const fleet = await login(OWNER, PW.owner, 'fleet');
  expect(fleet.status).toBe(200);
  expect(fleet.body.user.roles).toContain('OPERATOR_ADMIN');
  state.ownerToken = fleet.body.accessToken;
  const mine = await call<Item>('GET', '/v1/fleet/operator', {
    token: state.ownerToken,
  });
  expect(mine.body.status).toBe('ACTIVE');
});

test('operator adds locations and a vehicle with photos; listing needs a cover', async () => {
  const hours = Object.fromEntries(
    ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [
      d,
      d === 'sun' ? [] : [{ open: '08:00', close: '20:00' }],
    ]),
  );
  for (const [name, latitude, longitude] of [
    ['Changi Airport', 1.3644, 103.9915],
    ['Orchard', 1.3048, 103.8318],
  ] as const) {
    const loc = await call<Item>('POST', '/v1/fleet/locations', {
      token: state.ownerToken,
      data: {
        name,
        address: `${name}, Singapore`,
        latitude,
        longitude,
        timezone: 'Asia/Singapore',
        openingHours: hours,
        contactPhone: '+65 6000 0001',
      },
    });
    expect(loc.status).toBe(201);
    state.loc.push(loc.body.id);
  }
  const badZone = await call('POST', '/v1/fleet/locations', {
    token: state.ownerToken,
    data: {
      name: 'X',
      address: 'X',
      latitude: 1,
      longitude: 1,
      timezone: 'Mars/Base',
      openingHours: hours,
    },
  });
  expect(badZone.status).toBe(422);

  const cats = await call<{ items: Item[] }>('GET', '/v1/catalog/categories');
  const vehicle = {
    registrationNumber: `${PLATE.slice(0, 3).toLowerCase()} ${PLATE.slice(3)}`,
    make: 'Toyota',
    model: 'Corolla Altis',
    year: 2023,
    categoryId: cats.body.items[0]?.id,
    transmission: 'AUTOMATIC',
    fuelType: 'PETROL',
    seats: 5,
    doors: 4,
    luggage: 2,
    dailyRate: { amountMinor: 12000, currency: 'SGD' },
    locationId: state.loc[0],
    description: 'Clean, serviced on schedule.',
  };
  const created = await call<Item>('POST', '/v1/fleet/vehicles', {
    token: state.ownerToken,
    data: vehicle,
  });
  expect(created.status).toBe(201);
  expect(created.body.registrationNumber).toBe(PLATE);
  expect(created.body.listed).toBe(false);
  state.vehicleId = created.body.id;
  const dup = await call('POST', '/v1/fleet/vehicles', {
    token: state.ownerToken,
    data: vehicle,
  });
  expect(dup.body.code).toBe('REGISTRATION_TAKEN');

  const image = readFileSync(resolve(__dirname, 'fixtures/car-with-gps.jpg'));
  const photoPath = `/v1/fleet/vehicles/${state.vehicleId}/photos`;
  for (let i = 0; i < 3; i++) {
    const up = await call<Item>('POST', photoPath, {
      token: state.ownerToken,
      multipart: {
        file: { name: 'car.jpg', mimeType: 'image/jpeg', buffer: image },
      },
    });
    expect(up.status).toBe(201);
    state.photoIds.push(up.body.id);
    if (i === 0) {
      const served = await api.get(`/v1/catalog/photos/${up.body.key}`);
      expect(served.status()).toBe(200);
      // The camera name and GPS block in the upload must not survive processing.
      expect((await served.body()).includes('TestCam')).toBe(false);
    }
  }
  const fake = await call('POST', photoPath, {
    token: state.ownerToken,
    multipart: {
      file: {
        name: 'x.jpg',
        mimeType: 'image/jpeg',
        buffer: Buffer.from('not an image'),
      },
    },
  });
  expect(fake.status).toBeGreaterThanOrEqual(400);
  expect(fake.status).toBeLessThan(500);

  const listPath = `/v1/fleet/vehicles/${state.vehicleId}/listing`;
  const refused = await call('POST', listPath, { token: state.ownerToken });
  expect(refused.status).toBe(422);
  expect(refused.body.code).toBe('LISTING_INCOMPLETE');

  const cover = await call('PATCH', `${photoPath}/${state.photoIds[0]}`, {
    token: state.ownerToken,
    data: { isCover: true },
  });
  expect(cover.status).toBe(200);
  expect(
    (await call('POST', listPath, { token: state.ownerToken })).status,
  ).toBeLessThan(300);
  const listed = await call<Item>(
    'GET',
    `/v1/fleet/vehicles/${state.vehicleId}`,
    { token: state.ownerToken },
  );
  expect(listed.body.listed).toBe(true);
});

test('maintenance window puts the vehicle in maintenance; overlap is refused', async () => {
  const body = {
    startsAt: new Date(Date.now() - 60_000).toISOString(),
    endsAt: new Date(Date.now() + 86_400_000).toISOString(),
    type: 'SERVICE',
    note: 'Annual service',
  };
  const path = `/v1/fleet/vehicles/${state.vehicleId}/maintenance`;
  expect(
    (await call('POST', path, { token: state.ownerToken, data: body })).status,
  ).toBe(201);
  const overlap = await call('POST', path, {
    token: state.ownerToken,
    data: { ...body, type: 'REPAIR' },
  });
  expect(overlap.body.code).toBe('MAINTENANCE_OVERLAP');
  const v = await call<Item>('GET', `/v1/fleet/vehicles/${state.vehicleId}`, {
    token: state.ownerToken,
  });
  expect(v.body.status).toBe('IN_MAINTENANCE');
});

test('staff limited to one location sees only that location; another operator gets 404', async () => {
  await invite(
    state.ownerToken,
    '/v1/fleet/staff/invitations',
    STAFF,
    'Sam Staff',
    { locationIds: [state.loc[1]] },
    PW.staff,
  );
  const second = await call<Item>('POST', '/v1/fleet/vehicles', {
    token: state.ownerToken,
    data: {
      registrationNumber: `SGF${T % 10000}B`,
      make: 'Honda',
      model: 'Jazz',
      year: 2022,
      categoryId: (
        await call<{ items: Item[] }>('GET', '/v1/catalog/categories')
      ).body.items[0]?.id,
      transmission: 'AUTOMATIC',
      fuelType: 'PETROL',
      seats: 5,
      doors: 4,
      luggage: 2,
      dailyRate: { amountMinor: 9000, currency: 'SGD' },
      locationId: state.loc[1],
    },
  });
  expect(second.status).toBe(201);

  const staff = await login(STAFF, PW.staff, 'fleet');
  expect(staff.status).toBe(200);
  state.staffToken = staff.body.accessToken;
  const seen = await call<{ items: Item[] }>('GET', '/v1/fleet/vehicles', {
    token: state.staffToken,
  });
  expect(seen.body.items.map((v) => v.registrationNumber)).toEqual([
    second.body.registrationNumber,
  ]);
  expect(
    (
      await call('GET', `/v1/fleet/vehicles/${state.vehicleId}`, {
        token: state.staffToken,
      })
    ).status,
  ).toBe(404);
  expect(
    (
      await call('POST', '/v1/fleet/vehicles', {
        token: state.staffToken,
        data: {},
      })
    ).status,
  ).toBe(403);

  // A second operator, created and invited the same way.
  const other = await call<Item>('POST', '/v1/admin/operators', {
    token: state.adminToken,
    data: {
      name: 'Other Co',
      contactEmail: 'o@o.test',
      contactPhone: '+65 6000 0002',
    },
  });
  await invite(
    state.adminToken,
    `/v1/admin/operators/${other.body.id}/invitations`,
    OTHER,
    'Oli Other',
    {},
    PW.other,
  );
  state.otherToken = (await login(OTHER, PW.other, 'fleet')).body.accessToken;
  const path = `/v1/fleet/vehicles/${state.vehicleId}`;
  expect((await call('GET', path, { token: state.otherToken })).status).toBe(
    404,
  );
  expect(
    (
      await call('PATCH', path, {
        token: state.otherToken,
        data: { model: 'X' },
      })
    ).status,
  ).toBe(404);
});

test('fleet vehicle page in the browser', async ({ page }) => {
  await useGateway(page);
  await page.goto(`${FLEET_WEB}/sign-in`);
  await page.getByLabel('Email').fill(OWNER);
  await page.getByLabel('Password', { exact: true }).fill(PW.owner);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Vehicles' })).toBeVisible();
  await page.getByRole('link', { name: /Corolla Altis/ }).click();
  await expect(
    page.getByRole('heading', { name: /Toyota Corolla Altis 2023/ }),
  ).toBeVisible();
  await expect(page.getByText(PLATE)).toBeVisible();
  await expect(page.getByText('Listed', { exact: true })).toBeVisible();
});
