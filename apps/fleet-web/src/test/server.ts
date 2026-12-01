import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';
import type { Location, Vehicle } from '../api/types';

export const session = (role: 'OPERATOR_ADMIN' | 'OPERATOR_STAFF') => ({
  accessToken: 'tok',
  tokenType: 'Bearer',
  expiresIn: 900,
  user: {
    id: 'u1',
    email: 'ada@demo.example',
    fullName: 'Ada Admin',
    emailVerified: true,
    roles: [role],
  },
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

/** Make the start-up refresh succeed, so the app starts signed in. */
export const signedIn = (role: 'OPERATOR_ADMIN' | 'OPERATOR_STAFF') =>
  http.post('/v1/auth/refresh', () => HttpResponse.json(session(role)));

const week = (open: boolean) => {
  const day = open ? [{ open: '08:00', close: '20:00' }] : [];
  return { mon: day, tue: day, wed: day, thu: day, fri: day, sat: [], sun: [] };
};

export const changi: Location = {
  id: 'l1',
  name: 'Changi Airport',
  address: 'Airport Boulevard',
  latitude: 1.36,
  longitude: 103.99,
  timezone: 'Asia/Singapore',
  openingHours: week(true),
  contactPhone: null,
  active: true,
};

export const orchard: Location = {
  ...changi,
  id: 'l2',
  name: 'Orchard',
  address: 'Orchard Road',
};

export const corolla: Vehicle = {
  id: 'v1',
  registrationNumber: 'SGX1234A',
  make: 'Toyota',
  model: 'Corolla Altis',
  year: 2023,
  categoryId: 'c1',
  transmission: 'AUTOMATIC',
  fuelType: 'PETROL',
  seats: 5,
  doors: 4,
  luggage: 2,
  dailyRate: { amountMinor: 12000, currency: 'SGD' },
  locationId: 'l1',
  description: null,
  status: 'ACTIVE',
  listed: false,
  photos: [],
};

const etagged = (body: object) =>
  HttpResponse.json(body, { headers: { ETag: '"v1"' } });

/** Default: signed out, and a plain fleet with one vehicle. Tests override what they care about. */
export const server = setupServer(
  http.post('/v1/auth/refresh', () =>
    problem(401, 'UNAUTHENTICATED', 'Sign in required'),
  ),
  http.get('/v1/fleet/operator', () =>
    etagged({
      id: 'o1',
      displayName: 'Demo Rentals',
      contactEmail: 'hello@demo.example',
      contactPhone: null,
      turnaroundBufferMinutes: 120,
    }),
  ),
  http.get('/v1/fleet/locations', () =>
    HttpResponse.json({ items: [changi, orchard] }),
  ),
  http.get('/v1/catalog/categories', () =>
    HttpResponse.json({
      items: [
        { id: 'c1', name: 'Economy' },
        { id: 'c2', name: 'SUV' },
      ],
    }),
  ),
  http.get('/v1/fleet/vehicles', () =>
    HttpResponse.json({ items: [corolla], nextCursor: null }),
  ),
  http.get('/v1/fleet/vehicles/:id', () => etagged(corolla)),
  http.get('/v1/fleet/vehicles/:id/maintenance', () =>
    HttpResponse.json({ items: [] }),
  ),
  http.get('/v1/fleet/staff', () =>
    HttpResponse.json({ items: [], pendingInvitations: [] }),
  ),
);
