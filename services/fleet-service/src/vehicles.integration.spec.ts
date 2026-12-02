import { type Harness, jpeg, startHarness } from './test/harness';

describe('vehicles', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await startHarness();
  });
  afterAll(() => h.close());
  beforeEach(() => h.reset());

  async function setup() {
    const op = await h.seedOperator();
    const loc = await h.seedLocation(op.id);
    const auth = await h.operatorAdmin(op.id);
    const categoryId = await h.categoryId('Sedan');
    const body = {
      registrationNumber: 'sgx 1234 a',
      make: 'Toyota',
      model: 'Corolla Altis',
      year: 2023,
      categoryId,
      locationId: loc.id,
      dailyRate: { amountMinor: 9500, currency: 'SGD' },
    };
    return { op, loc, auth, categoryId, body };
  }

  it('creates an unlisted vehicle with a normalised registration, ETag and audit record', async () => {
    const { op, auth, body } = await setup();
    const res = await h.http
      .post('/v1/fleet/vehicles')
      .set('Authorization', auth)
      .send(body)
      .expect(201);
    expect(res.headers.etag).toBe('"v1"');
    expect(res.body).toMatchObject({
      operatorId: op.id,
      registrationNumber: 'SGX1234A',
      status: 'ACTIVE',
      listed: false,
      dailyRate: { amountMinor: 9500, currency: 'SGD' },
      photos: [],
      transmission: null,
      version: 1,
    });
    expect(res.body.id).toEqual(expect.any(String));
    expect(
      await h.prisma.auditRecord.count({
        where: { action: 'vehicle.created', resourceId: res.body.id },
      }),
    ).toBe(1);
  });

  it('refuses a duplicate registration across the platform with 409 REGISTRATION_TAKEN', async () => {
    const { auth, body } = await setup();
    await h.http
      .post('/v1/fleet/vehicles')
      .set('Authorization', auth)
      .send(body)
      .expect(201);
    const same = await h.http
      .post('/v1/fleet/vehicles')
      .set('Authorization', auth)
      .send({ ...body, registrationNumber: 'SGX1234A' })
      .expect(409);
    expect(same.body.code).toBe('REGISTRATION_TAKEN');
    const other = await h.seedOperator('Other');
    const otherLoc = await h.seedLocation(other.id);
    const res = await h.http
      .post('/v1/fleet/vehicles')
      .set('Authorization', await h.operatorAdmin(other.id))
      .send({
        ...body,
        locationId: otherLoc.id,
        registrationNumber: ' Sgx1234a ',
      })
      .expect(409);
    expect(res.body.code).toBe('REGISTRATION_TAKEN');
  });

  it('validates the body: rate above zero, SGD only, known location and category', async () => {
    const { auth, body } = await setup();
    const other = await h.seedOperator('Other');
    const foreign = await h.seedLocation(other.id);
    const cases: [object, string][] = [
      [
        { dailyRate: { amountMinor: 0, currency: 'SGD' } },
        'dailyRate.amountMinor',
      ],
      [
        { dailyRate: { amountMinor: 100, currency: 'USD' } },
        'dailyRate.currency',
      ],
      [{ registrationNumber: '!!' }, 'registrationNumber'],
      [{ year: 1900 }, 'year'],
      [{ transmission: 'CVT' }, 'transmission'],
      [{ locationId: foreign.id }, 'locationId'],
      [{ categoryId: '01940000-0000-7000-8000-0000000000ff' }, 'categoryId'],
    ];
    for (const [override, field] of cases) {
      const res = await h.http
        .post('/v1/fleet/vehicles')
        .set('Authorization', auth)
        .send({ ...body, ...override })
        .expect(422);
      expect(res.body.errors.map((e: { field: string }) => e.field)).toContain(
        field,
      );
    }
  });

  it('updates with If-Match, refuses stale versions and a taken registration', async () => {
    const { auth, body } = await setup();
    const a = await h.http
      .post('/v1/fleet/vehicles')
      .set('Authorization', auth)
      .send(body)
      .expect(201);
    const b = await h.http
      .post('/v1/fleet/vehicles')
      .set('Authorization', auth)
      .send({ ...body, registrationNumber: 'SGY5678B' })
      .expect(201);
    const res = await h.http
      .patch(`/v1/fleet/vehicles/${a.body.id}`)
      .set('Authorization', auth)
      .set('If-Match', '"v1"')
      .send({ dailyRate: { amountMinor: 12000, currency: 'SGD' }, seats: 5 })
      .expect(200);
    expect(res.body).toMatchObject({
      dailyRate: { amountMinor: 12000, currency: 'SGD' },
      seats: 5,
      version: 2,
    });
    expect(res.headers.etag).toBe('"v2"');
    await h.http
      .patch(`/v1/fleet/vehicles/${a.body.id}`)
      .set('Authorization', auth)
      .set('If-Match', '"v1"')
      .send({ seats: 4 })
      .expect(412);
    await h.http
      .patch(`/v1/fleet/vehicles/${b.body.id}`)
      .set('Authorization', auth)
      .send({ registrationNumber: 'sgx1234a' })
      .expect(409);
    const got = await h.http
      .get(`/v1/fleet/vehicles/${a.body.id}`)
      .set('Authorization', auth)
      .expect(200);
    expect(got.headers.etag).toBe('"v2"');
  });

  it('lists with filters, search and cursor pagination', async () => {
    const { op, loc, auth } = await setup();
    const loc2 = await h.seedLocation(op.id, { name: 'Orchard' });
    const suv = await h.categoryId('SUV');
    const v1 = await h.seedVehicle(op.id, loc.id, {
      registrationNumber: 'AAA1111A',
      model: 'Corolla',
    });
    const v2 = await h.seedVehicle(op.id, loc2.id, {
      registrationNumber: 'BBB2222B',
      model: 'RAV4',
      categoryId: suv,
      listed: true,
      transmission: 'AUTOMATIC',
      fuelType: 'PETROL',
      seats: 5,
      doors: 4,
      luggage: 2,
      description: 'd',
    });
    const v3 = await h.seedVehicle(op.id, loc.id, {
      registrationNumber: 'CCC3333C',
      operationalStatus: 'RETIRED',
    });
    const ids = async (query: string) =>
      (
        await h.http
          .get(`/v1/fleet/vehicles?${query}`)
          .set('Authorization', auth)
          .expect(200)
      ).body.items.map((v: { id: string }) => v.id);
    expect(await ids('')).toEqual([v3.id, v2.id, v1.id]);
    expect(await ids(`location=${loc2.id}`)).toEqual([v2.id]);
    expect(await ids(`category=${suv}`)).toEqual([v2.id]);
    expect(await ids('status=RETIRED')).toEqual([v3.id]);
    expect(await ids('status=ACTIVE')).toEqual([v2.id, v1.id]);
    expect(await ids('listed=true')).toEqual([v2.id]);
    expect(await ids('q=bbb 22')).toEqual([v2.id]);
    expect(await ids('q=rav')).toEqual([v2.id]);
    const first = await h.http
      .get('/v1/fleet/vehicles?limit=2')
      .set('Authorization', auth)
      .expect(200);
    expect(first.body.items).toHaveLength(2);
    const second = await h.http
      .get(`/v1/fleet/vehicles?limit=2&cursor=${first.body.nextCursor}`)
      .set('Authorization', auth)
      .expect(200);
    expect(second.body.items.map((v: { id: string }) => v.id)).toEqual([v1.id]);
    expect(second.body.nextCursor).toBeNull();
    // Staff see only their locations' vehicles.
    const staff = await h.staff(op.id, [loc2.id]);
    const mine = await h.http
      .get('/v1/fleet/vehicles')
      .set('Authorization', staff)
      .expect(200);
    expect(mine.body.items.map((v: { id: string }) => v.id)).toEqual([v2.id]);
  });

  it('lists only when complete with a cover photo (RULE-31), and unlists', async () => {
    const { auth, body } = await setup();
    const created = await h.http
      .post('/v1/fleet/vehicles')
      .set('Authorization', auth)
      .send(body)
      .expect(201);
    const id = created.body.id as string;
    const refused = await h.http
      .post(`/v1/fleet/vehicles/${id}/listing`)
      .set('Authorization', auth)
      .expect(422);
    expect(refused.body.code).toBe('LISTING_INCOMPLETE');
    expect(refused.body.errors.map((e: { field: string }) => e.field)).toEqual([
      'transmission',
      'fuelType',
      'seats',
      'doors',
      'luggage',
      'description',
      'coverPhoto',
    ]);
    await h.http
      .patch(`/v1/fleet/vehicles/${id}`)
      .set('Authorization', auth)
      .send({
        transmission: 'AUTOMATIC',
        fuelType: 'PETROL',
        seats: 5,
        doors: 4,
        luggage: 2,
        description: 'Clean.',
      })
      .expect(200);
    const photo = await h.http
      .post(`/v1/fleet/vehicles/${id}/photos`)
      .set('Authorization', auth)
      .attach('file', await jpeg({ width: 64, height: 64 }), {
        filename: 'a.jpg',
        contentType: 'image/jpeg',
      })
      .expect(201);
    const noCover = await h.http
      .post(`/v1/fleet/vehicles/${id}/listing`)
      .set('Authorization', auth)
      .expect(422);
    expect(noCover.body.errors.map((e: { field: string }) => e.field)).toEqual([
      'coverPhoto',
    ]);
    await h.http
      .patch(`/v1/fleet/vehicles/${id}/photos/${photo.body.id}`)
      .set('Authorization', auth)
      .send({ isCover: true })
      .expect(200);
    const listed = await h.http
      .post(`/v1/fleet/vehicles/${id}/listing`)
      .set('Authorization', auth)
      .expect(200);
    expect(listed.body.listed).toBe(true);
    // A listed vehicle cannot lose a required field.
    await h.http
      .patch(`/v1/fleet/vehicles/${id}`)
      .set('Authorization', auth)
      .send({ description: null })
      .expect(422)
      .expect((r) => expect(r.body.code).toBe('LISTING_INCOMPLETE'));
    const unlisted = await h.http
      .delete(`/v1/fleet/vehicles/${id}/listing`)
      .set('Authorization', auth)
      .expect(200);
    expect(unlisted.body.listed).toBe(false);
  });

  it('retiring unlists, stamps retired_at and is final (RULE-32)', async () => {
    const { op, loc, auth } = await setup();
    const v = await h.seedVehicle(op.id, loc.id, {
      listed: true,
      transmission: 'AUTOMATIC',
      fuelType: 'PETROL',
      seats: 5,
      doors: 4,
      luggage: 2,
      description: 'd',
    });
    const maintenance = await h.http
      .put(`/v1/fleet/vehicles/${v.id}/status`)
      .set('Authorization', auth)
      .send({ status: 'IN_MAINTENANCE' })
      .expect(200);
    expect(maintenance.body.status).toBe('IN_MAINTENANCE');
    await h.http
      .put(`/v1/fleet/vehicles/${v.id}/status`)
      .set('Authorization', auth)
      .send({ status: 'ACTIVE' })
      .expect(200);
    const res = await h.http
      .put(`/v1/fleet/vehicles/${v.id}/status`)
      .set('Authorization', auth)
      .send({ status: 'RETIRED' })
      .expect(200);
    expect(res.body).toMatchObject({ status: 'RETIRED', listed: false });
    expect(res.body.retiredAt).toEqual(expect.any(String));
    for (const status of ['ACTIVE', 'IN_MAINTENANCE']) {
      const back = await h.http
        .put(`/v1/fleet/vehicles/${v.id}/status`)
        .set('Authorization', auth)
        .send({ status })
        .expect(409);
      expect(back.body.code).toBe('VEHICLE_RETIRED');
    }
    await h.http
      .put(`/v1/fleet/vehicles/${v.id}/status`)
      .set('Authorization', auth)
      .send({ status: 'RETIRED' })
      .expect(200);
    await h.http
      .post(`/v1/fleet/vehicles/${v.id}/listing`)
      .set('Authorization', auth)
      .expect(409);
    await h.http
      .put(`/v1/fleet/vehicles/${v.id}/status`)
      .set('Authorization', auth)
      .send({ status: 'GONE' })
      .expect(422);
    expect(
      await h.prisma.auditRecord.count({
        where: { action: 'vehicle.retired' },
      }),
    ).toBe(1);
  });
});
