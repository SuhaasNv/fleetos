import { type Harness, jpeg, startHarness } from './test/harness';

/** NFR-SEC-005 / FR-OPS-009: other operators and out-of-location staff get 404 on every resource route. */
describe('operator and location isolation', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await startHarness();
  });
  afterAll(() => h.close());
  beforeEach(() => h.reset());

  async function world() {
    const a = await h.seedOperator('Operator A');
    const b = await h.seedOperator('Operator B');
    const locA1 = await h.seedLocation(a.id, { name: 'A1' });
    const locA2 = await h.seedLocation(a.id, { name: 'A2' });
    const vehicle = await h.seedVehicle(a.id, locA1.id);
    const adminA = await h.operatorAdmin(a.id);
    const photo = await h.http
      .post(`/v1/fleet/vehicles/${vehicle.id}/photos`)
      .set('Authorization', adminA)
      .attach('file', await jpeg({ width: 64, height: 64 }), {
        filename: 'a.jpg',
        contentType: 'image/jpeg',
      })
      .expect(201);
    const window = await h.http
      .post(`/v1/fleet/vehicles/${vehicle.id}/maintenance`)
      .set('Authorization', adminA)
      .send({
        startsAt: new Date(Date.now() + 86_400_000).toISOString(),
        endsAt: new Date(Date.now() + 90_000_000).toISOString(),
        type: 'SERVICE',
      })
      .expect(201);
    const v = `/v1/fleet/vehicles/${vehicle.id}`;
    const routes: [string, string, object?][] = [
      ['get', `/v1/fleet/locations/${locA1.id}`],
      ['patch', `/v1/fleet/locations/${locA1.id}`, { name: 'hijack' }],
      ['get', v],
      ['patch', v, { make: 'hijack' }],
      ['post', `${v}/listing`],
      ['delete', `${v}/listing`],
      ['put', `${v}/status`, { status: 'RETIRED' }],
      ['patch', `${v}/photos/${photo.body.id}`, { isCover: true }],
      ['delete', `${v}/photos/${photo.body.id}`],
      ['get', `${v}/maintenance`],
      [
        'post',
        `${v}/maintenance`,
        {
          startsAt: '2030-01-01T00:00:00Z',
          endsAt: '2030-01-02T00:00:00Z',
          type: 'SERVICE',
        },
      ],
      ['post', `${v}/maintenance/${window.body.id}/complete`],
      ['post', `${v}/maintenance/${window.body.id}/cancel`],
    ];
    return { a, b, locA1, locA2, vehicle, adminA, routes, v };
  }

  it('another operator gets 404 on every location, vehicle, photo and maintenance route, and changes nothing', async () => {
    const { b, vehicle, routes, locA1, v } = await world();
    const adminB = await h.operatorAdmin(b.id);
    const photoCount = await h.prisma.vehiclePhoto.count();
    for (const [method, path, body] of routes) {
      const res = await h.http[method as 'get'](path)
        .set('Authorization', adminB)
        .send(body);
      expect([method, path, res.status, res.body.code]).toEqual([
        method,
        path,
        404,
        'NOT_FOUND',
      ]);
    }
    // The photo upload route too (multipart).
    const up = await h.http
      .post(`${v}/photos`)
      .set('Authorization', adminB)
      .attach('file', await jpeg({ width: 64, height: 64 }), {
        filename: 'a.jpg',
        contentType: 'image/jpeg',
      });
    expect(up.status).toBe(404);
    expect(await h.prisma.vehiclePhoto.count()).toBe(photoCount);
    const row = await h.prisma.vehicle.findUniqueOrThrow({
      where: { id: vehicle.id },
    });
    expect(row).toMatchObject({
      make: 'Toyota',
      version: 1,
      listed: false,
      operationalStatus: 'ACTIVE',
    });
    expect(
      (await h.prisma.location.findUniqueOrThrow({ where: { id: locA1.id } }))
        .name,
    ).toBe('A1');
  });

  it('another operator’s lists never contain this operator’s data', async () => {
    const { b } = await world();
    const adminB = await h.operatorAdmin(b.id);
    for (const path of ['/v1/fleet/locations', '/v1/fleet/vehicles']) {
      const res = await h.http
        .get(path)
        .set('Authorization', adminB)
        .expect(200);
      expect(res.body.items).toEqual([]);
    }
    const profile = await h.http
      .get('/v1/fleet/operator')
      .set('Authorization', adminB)
      .expect(200);
    expect(profile.body.name).toBe('Operator B');
  });

  it('cannot create a vehicle in another operator’s location', async () => {
    const { b, locA1 } = await world();
    const res = await h.http
      .post('/v1/fleet/vehicles')
      .set('Authorization', await h.operatorAdmin(b.id))
      .send({
        registrationNumber: 'ZZZ9999Z',
        make: 'x',
        model: 'y',
        year: 2022,
        categoryId: await h.categoryId(),
        locationId: locA1.id,
        dailyRate: { amountMinor: 100, currency: 'SGD' },
      })
      .expect(422);
    expect(res.body.errors[0].field).toBe('locationId');
  });

  it('staff outside the vehicle’s location get 404 on its read routes; inside they can read', async () => {
    const { a, locA1, locA2, vehicle, v } = await world();
    const outside = await h.staff(a.id, [locA2.id]);
    for (const path of [
      `/v1/fleet/locations/${locA1.id}`,
      v,
      `${v}/maintenance`,
    ]) {
      await h.http.get(path).set('Authorization', outside).expect(404);
    }
    const list = await h.http
      .get('/v1/fleet/vehicles')
      .set('Authorization', outside)
      .expect(200);
    expect(list.body.items).toEqual([]);
    const inside = await h.staff(a.id, [locA1.id]);
    for (const path of [
      `/v1/fleet/locations/${locA1.id}`,
      v,
      `${v}/maintenance`,
    ]) {
      await h.http.get(path).set('Authorization', inside).expect(200);
    }
    const mine = await h.http
      .get('/v1/fleet/vehicles')
      .set('Authorization', inside)
      .expect(200);
    expect(mine.body.items.map((x: { id: string }) => x.id)).toEqual([
      vehicle.id,
    ]);
  });

  it('staff with no locations see nothing; staff of another operator see 404', async () => {
    const { a, b, locA1, v } = await world();
    const none = await h.staff(a.id, []);
    expect(
      (
        await h.http
          .get('/v1/fleet/vehicles')
          .set('Authorization', none)
          .expect(200)
      ).body.items,
    ).toEqual([]);
    expect(
      (
        await h.http
          .get('/v1/fleet/locations')
          .set('Authorization', none)
          .expect(200)
      ).body.items,
    ).toEqual([]);
    const foreign = await h.staff(b.id, [locA1.id]); // even claiming A's location
    await h.http.get(v).set('Authorization', foreign).expect(404);
  });

  it('staff cannot write at all (403), whatever the location', async () => {
    const { a, locA1, routes } = await world();
    const staff = await h.staff(a.id, [locA1.id]);
    for (const [method, path, body] of routes.filter(([m]) => m !== 'get')) {
      const res = await h.http[method as 'post'](path)
        .set('Authorization', staff)
        .send(body);
      expect([method, path, res.status]).toEqual([method, path, 403]);
    }
  });
});
