import {
  LOCATION_BODY,
  type Harness,
  WEEK_HOURS,
  startHarness,
} from './test/harness';

describe('operator profile and locations', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await startHarness();
  });
  afterAll(() => h.close());
  beforeEach(() => h.reset());

  describe('operator profile (FR-FLT-010, 011)', () => {
    it('shows the profile with the default turnaround buffer of 2 hours and an ETag', async () => {
      const op = await h.seedOperator('Demo Rentals');
      const res = await h.http
        .get('/v1/fleet/operator')
        .set('Authorization', await h.operatorAdmin(op.id))
        .expect(200);
      expect(res.headers.etag).toBe('"v1"');
      expect(res.body).toMatchObject({
        id: op.id,
        name: 'Demo Rentals',
        turnaroundBufferMinutes: 120,
        contactEmail: 'ops@example.com',
      });
    });

    it('updates name, contacts and buffer, bumps the version and audits it', async () => {
      const op = await h.seedOperator();
      const auth = await h.operatorAdmin(op.id);
      const res = await h.http
        .patch('/v1/fleet/operator')
        .set('Authorization', auth)
        .set('If-Match', '"v1"')
        .send({
          name: 'Demo Rentals Pte Ltd',
          turnaroundBufferMinutes: 0,
          contactPhone: '+65 6000 0000',
        })
        .expect(200);
      expect(res.headers.etag).toBe('"v2"');
      expect(res.body).toMatchObject({
        name: 'Demo Rentals Pte Ltd',
        turnaroundBufferMinutes: 0,
        contactPhone: '+65 6000 0000',
        version: 2,
      });
      const audit = await h.prisma.auditRecord.findFirstOrThrow({
        where: { action: 'operator.updated' },
      });
      expect(audit).toMatchObject({
        resourceId: op.id,
        actorType: 'USER',
        service: 'fleet-service',
      });
    });

    it('refuses a stale If-Match with 412 and a buffer outside 0 to 1440 with 422', async () => {
      const op = await h.seedOperator();
      const auth = await h.operatorAdmin(op.id);
      await h.http
        .patch('/v1/fleet/operator')
        .set('Authorization', auth)
        .set('If-Match', '"v7"')
        .send({ name: 'x' })
        .expect(412)
        .expect((r) => expect(r.body.code).toBe('PRECONDITION_FAILED'));
      for (const minutes of [-1, 1441, 1.5]) {
        const res = await h.http
          .patch('/v1/fleet/operator')
          .set('Authorization', auth)
          .send({ turnaroundBufferMinutes: minutes })
          .expect(422);
        expect(res.body.errors[0].field).toBe('turnaroundBufferMinutes');
      }
      await h.http
        .patch('/v1/fleet/operator')
        .set('Authorization', auth)
        .send({})
        .expect(422);
      await h.http
        .patch('/v1/fleet/operator')
        .set('Authorization', auth)
        .send({ turnaroundBufferMinutes: 1440 })
        .expect(200);
    });

    it('answers 404 when the token names an operator that does not exist', async () => {
      const auth = await h.operatorAdmin(
        '01940000-0000-7000-8000-0000000000aa',
      );
      await h.http
        .get('/v1/fleet/operator')
        .set('Authorization', auth)
        .expect(404);
    });
  });

  describe('locations (FR-FLT-008)', () => {
    it('creates a location with time zone and opening hours', async () => {
      const op = await h.seedOperator();
      const res = await h.http
        .post('/v1/fleet/locations')
        .set('Authorization', await h.operatorAdmin(op.id))
        .send(LOCATION_BODY)
        .expect(201);
      expect(res.headers.etag).toBe('"v1"');
      expect(res.body).toMatchObject({
        operatorId: op.id,
        name: 'Changi Airport',
        latitude: 1.3644,
        longitude: 103.9915,
        timezone: 'Asia/Singapore',
        active: true,
        version: 1,
      });
      expect(res.body.openingHours.sun).toEqual([]);
      expect(res.body.openingHours.mon).toEqual([
        { open: '08:00', close: '20:00' },
      ]);
      expect(
        await h.prisma.auditRecord.count({
          where: { action: 'location.created' },
        }),
      ).toBe(1);
    });

    it('refuses an unknown time zone, bad hours and coordinates out of range with 422 and field errors', async () => {
      const op = await h.seedOperator();
      const auth = await h.operatorAdmin(op.id);
      const cases: [object, string][] = [
        [{ timezone: 'Mars/Olympus' }, 'timezone'],
        [{ timezone: 'SGT' }, 'timezone'],
        [
          {
            openingHours: {
              ...WEEK_HOURS,
              mon: [{ open: '20:00', close: '08:00' }],
            },
          },
          'openingHours.mon',
        ],
        [{ openingHours: { mon: [] } }, 'openingHours.tue'],
        [{ latitude: 91 }, 'latitude'],
        [{ longitude: -181 }, 'longitude'],
        [{ name: '' }, 'name'],
      ];
      for (const [override, field] of cases) {
        const res = await h.http
          .post('/v1/fleet/locations')
          .set('Authorization', auth)
          .send({ ...LOCATION_BODY, ...override })
          .expect(422);
        expect(res.body.code).toBe('VALIDATION_FAILED');
        expect(
          res.body.errors.map((e: { field: string }) => e.field),
        ).toContain(field);
      }
    });

    it('lists with cursor pagination, newest first, only the operator’s own', async () => {
      const op = await h.seedOperator();
      const other = await h.seedOperator('Other');
      const ids: string[] = [];
      for (const name of ['A', 'B', 'C']) {
        ids.push((await h.seedLocation(op.id, { name })).id);
      }
      await h.seedLocation(other.id, { name: 'Not mine' });
      const auth = await h.operatorAdmin(op.id);
      const first = await h.http
        .get('/v1/fleet/locations?limit=2')
        .set('Authorization', auth)
        .expect(200);
      expect(first.body.items.map((l: { name: string }) => l.name)).toEqual([
        'C',
        'B',
      ]);
      expect(first.body.nextCursor).toEqual(expect.any(String));
      const second = await h.http
        .get(`/v1/fleet/locations?limit=2&cursor=${first.body.nextCursor}`)
        .set('Authorization', auth)
        .expect(200);
      expect(second.body.items.map((l: { name: string }) => l.name)).toEqual([
        'A',
      ]);
      expect(second.body.nextCursor).toBeNull();
      await h.http
        .get('/v1/fleet/locations?limit=51')
        .set('Authorization', auth)
        .expect(422);
      await h.http
        .get('/v1/fleet/locations?cursor=garbage')
        .set('Authorization', auth)
        .expect(422);
    });

    it('staff see only their assigned locations', async () => {
      const op = await h.seedOperator();
      const a = await h.seedLocation(op.id, { name: 'A' });
      const b = await h.seedLocation(op.id, { name: 'B' });
      const auth = await h.staff(op.id, [a.id]);
      const list = await h.http
        .get('/v1/fleet/locations')
        .set('Authorization', auth)
        .expect(200);
      expect(list.body.items.map((l: { id: string }) => l.id)).toEqual([a.id]);
      await h.http
        .get(`/v1/fleet/locations/${a.id}`)
        .set('Authorization', auth)
        .expect(200);
      await h.http
        .get(`/v1/fleet/locations/${b.id}`)
        .set('Authorization', auth)
        .expect(404);
      // Cursor paging keeps the limit.
      const paged = await h.http
        .get(
          `/v1/fleet/locations?cursor=${Buffer.from(b.id).toString('base64url')}`,
        )
        .set('Authorization', auth)
        .expect(200);
      expect(paged.body.items.map((l: { id: string }) => l.id)).toEqual(
        [a.id].filter((id) => id < b.id),
      );
    });

    it('updates with If-Match, refuses stale versions and can deactivate', async () => {
      const op = await h.seedOperator();
      const loc = await h.seedLocation(op.id);
      const auth = await h.operatorAdmin(op.id);
      const res = await h.http
        .patch(`/v1/fleet/locations/${loc.id}`)
        .set('Authorization', auth)
        .set('If-Match', '"v1"')
        .send({ name: 'Changi T3', active: false, contactPhone: null })
        .expect(200);
      expect(res.body).toMatchObject({
        name: 'Changi T3',
        active: false,
        contactPhone: null,
        version: 2,
      });
      expect(res.headers.etag).toBe('"v2"');
      await h.http
        .patch(`/v1/fleet/locations/${loc.id}`)
        .set('Authorization', auth)
        .set('If-Match', '"v1"')
        .send({ name: 'Again' })
        .expect(412);
      await h.http
        .patch(`/v1/fleet/locations/${loc.id}`)
        .set('Authorization', auth)
        .send({ timezone: 'Nope/Nope' })
        .expect(422);
      const got = await h.http
        .get(`/v1/fleet/locations/${loc.id}`)
        .set('Authorization', auth)
        .expect(200);
      expect(got.headers.etag).toBe('"v2"');
      await h.http
        .get('/v1/fleet/locations/not-a-uuid')
        .set('Authorization', auth)
        .expect(404);
    });

    it('the public catalog lists active locations of active operators only', async () => {
      const active = await h.seedOperator('Active Co');
      const invited = await h.seedOperator('Invited Co', 'INVITED');
      const suspended = await h.seedOperator('Suspended Co', 'SUSPENDED');
      const shown = await h.seedLocation(active.id, { name: 'Shown' });
      await h.seedLocation(active.id, { name: 'Closed', active: false });
      await h.seedLocation(invited.id, { name: 'Invited' });
      await h.seedLocation(suspended.id, { name: 'Suspended' });
      const res = await h.http.get('/v1/catalog/locations').expect(200);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0]).toMatchObject({
        id: shown.id,
        operatorName: 'Active Co',
        timezone: 'Asia/Singapore',
      });
      expect(res.body.items[0]).not.toHaveProperty('contactPhone');
      expect(res.body.nextCursor).toBeNull();
    });
  });
});
