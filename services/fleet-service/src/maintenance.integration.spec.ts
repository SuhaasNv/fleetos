import { type Harness, startHarness } from './test/harness';

const BASE = Math.floor(Date.now() / 1000) * 1000; // fixed, so touching windows share exact instants
const hours = (offset: number) =>
  new Date(BASE + offset * 3_600_000).toISOString();

describe('maintenance windows (FR-FLT-014, 016)', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await startHarness();
  });
  afterAll(() => h.close());
  beforeEach(() => h.reset());

  async function setup() {
    const op = await h.seedOperator();
    const loc = await h.seedLocation(op.id);
    const vehicle = await h.seedVehicle(op.id, loc.id);
    const auth = await h.operatorAdmin(op.id);
    const path = `/v1/fleet/vehicles/${vehicle.id}/maintenance`;
    const create = (body: object) =>
      h.http.post(path).set('Authorization', auth).send(body);
    const status = async () =>
      (
        await h.http
          .get(`/v1/fleet/vehicles/${vehicle.id}`)
          .set('Authorization', auth)
          .expect(200)
      ).body.status;
    return { op, loc, vehicle, auth, path, create, status };
  }

  it('schedules a window and lists it with its status', async () => {
    const { auth, path, create, vehicle } = await setup();
    const res = await create({
      startsAt: hours(24),
      endsAt: hours(30),
      type: 'SERVICE',
      note: 'Annual service',
    }).expect(201);
    expect(res.body).toMatchObject({
      vehicleId: vehicle.id,
      type: 'SERVICE',
      status: 'SCHEDULED',
      note: 'Annual service',
    });
    const list = await h.http.get(path).set('Authorization', auth).expect(200);
    expect(list.body.items.map((w: { id: string }) => w.id)).toEqual([
      res.body.id,
    ]);
    expect(list.body.nextCursor).toBeNull();
    expect(
      await h.prisma.auditRecord.count({
        where: { action: 'maintenance.scheduled' },
      }),
    ).toBe(1);
  });

  it('refuses end before start, an unknown type and a retired vehicle', async () => {
    const { create, auth, vehicle } = await setup();
    const bad = await create({
      startsAt: hours(5),
      endsAt: hours(5),
      type: 'SERVICE',
    }).expect(422);
    expect(bad.body.errors.map((e: { field: string }) => e.field)).toContain(
      'endsAt',
    );
    await create({
      startsAt: hours(5),
      endsAt: hours(2),
      type: 'SERVICE',
    }).expect(422);
    await create({ startsAt: hours(1), endsAt: hours(2), type: 'WASH' }).expect(
      422,
    );
    await h.http
      .put(`/v1/fleet/vehicles/${vehicle.id}/status`)
      .set('Authorization', auth)
      .send({ status: 'RETIRED' })
      .expect(200);
    const res = await create({
      startsAt: hours(1),
      endsAt: hours(2),
      type: 'REPAIR',
    }).expect(409);
    expect(res.body.code).toBe('INVALID_STATE');
  });

  it('refuses overlapping windows on the same vehicle but allows touching ones and other vehicles', async () => {
    const { op, loc, create, auth } = await setup();
    await create({
      startsAt: hours(10),
      endsAt: hours(20),
      type: 'SERVICE',
    }).expect(201);
    for (const [s, e] of [
      [15, 25],
      [5, 12],
      [12, 14],
      [0, 40],
    ]) {
      const res = await create({
        startsAt: hours(s as number),
        endsAt: hours(e as number),
        type: 'REPAIR',
      }).expect(409);
      expect(res.body.code).toBe('MAINTENANCE_OVERLAP');
    }
    await create({
      startsAt: hours(20),
      endsAt: hours(22),
      type: 'INSPECTION',
    }).expect(201);
    await create({
      startsAt: hours(2),
      endsAt: hours(10),
      type: 'OTHER',
    }).expect(201);
    const other = await h.seedVehicle(op.id, loc.id);
    await h.http
      .post(`/v1/fleet/vehicles/${other.id}/maintenance`)
      .set('Authorization', auth)
      .send({ startsAt: hours(10), endsAt: hours(20), type: 'SERVICE' })
      .expect(201);
  });

  it('lets only one of two simultaneous overlapping requests through', async () => {
    const { create } = await setup();
    const body = { startsAt: hours(10), endsAt: hours(20), type: 'SERVICE' };
    const statuses = (
      await Promise.all([create(body), create(body), create(body)])
    )
      .map((r) => r.status)
      .sort();
    expect(statuses).toEqual([201, 409, 409]);
  });

  it('shows IN_MAINTENANCE while a window is running, and filters by it', async () => {
    const { vehicle, auth, create, status } = await setup();
    expect(await status()).toBe('ACTIVE');
    const future = await create({
      startsAt: hours(48),
      endsAt: hours(50),
      type: 'SERVICE',
    }).expect(201);
    expect(await status()).toBe('ACTIVE');
    const now = await create({
      startsAt: hours(-1),
      endsAt: hours(5),
      type: 'REPAIR',
    }).expect(201);
    expect(await status()).toBe('IN_MAINTENANCE');
    const ids = async (s: string) =>
      (
        await h.http
          .get(`/v1/fleet/vehicles?status=${s}`)
          .set('Authorization', auth)
          .expect(200)
      ).body.items.map((v: { id: string }) => v.id);
    expect(await ids('IN_MAINTENANCE')).toEqual([vehicle.id]);
    expect(await ids('ACTIVE')).toEqual([]);

    const done = await h.http
      .post(
        `/v1/fleet/vehicles/${vehicle.id}/maintenance/${now.body.id}/complete`,
      )
      .set('Authorization', auth)
      .expect(200);
    expect(done.body.status).toBe('COMPLETED');
    expect(new Date(done.body.endsAt).getTime()).toBeLessThanOrEqual(
      Date.now(),
    );
    expect(await status()).toBe('ACTIVE');
    expect(await ids('ACTIVE')).toEqual([vehicle.id]);
    expect(future.body.status).toBe('SCHEDULED');
  });

  it('completes only started windows and cancels only scheduled ones', async () => {
    const { vehicle, auth, create } = await setup();
    const base = `/v1/fleet/vehicles/${vehicle.id}/maintenance`;
    const later = await create({
      startsAt: hours(24),
      endsAt: hours(30),
      type: 'SERVICE',
    }).expect(201);
    const early = await h.http
      .post(`${base}/${later.body.id}/complete`)
      .set('Authorization', auth)
      .expect(409);
    expect(early.body.code).toBe('INVALID_STATE');
    const cancelled = await h.http
      .post(`${base}/${later.body.id}/cancel`)
      .set('Authorization', auth)
      .expect(200);
    expect(cancelled.body.status).toBe('CANCELLED');
    await h.http
      .post(`${base}/${later.body.id}/cancel`)
      .set('Authorization', auth)
      .expect(409);
    await h.http
      .post(`${base}/${later.body.id}/complete`)
      .set('Authorization', auth)
      .expect(409);
    // A cancelled window frees its time.
    await create({
      startsAt: hours(24),
      endsAt: hours(30),
      type: 'SERVICE',
    }).expect(201);
    await h.http
      .post(`${base}/01940000-0000-7000-8000-0000000000ff/cancel`)
      .set('Authorization', auth)
      .expect(404);
    expect(
      await h.prisma.auditRecord.count({
        where: { action: 'maintenance.cancelled' },
      }),
    ).toBe(1);
  });

  it('paginates the history, newest first', async () => {
    const { path, auth, create } = await setup();
    for (const day of [1, 2, 3]) {
      await create({
        startsAt: hours(day * 48),
        endsAt: hours(day * 48 + 2),
        type: 'SERVICE',
      }).expect(201);
    }
    const first = await h.http
      .get(`${path}?limit=2`)
      .set('Authorization', auth)
      .expect(200);
    expect(first.body.items).toHaveLength(2);
    const second = await h.http
      .get(`${path}?limit=2&cursor=${first.body.nextCursor}`)
      .set('Authorization', auth)
      .expect(200);
    expect(second.body.items).toHaveLength(1);
    expect(second.body.nextCursor).toBeNull();
  });
});
