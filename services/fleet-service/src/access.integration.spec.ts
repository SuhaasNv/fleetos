import { generateKeyPair } from 'jose';
import { type Harness, startHarness } from './test/harness';

describe('access control', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await startHarness();
  });
  afterAll(() => h.close());
  beforeEach(() => h.reset());

  describe('tokens', () => {
    it('answers 401 UNAUTHENTICATED without a token and with a malformed one', async () => {
      for (const header of [undefined, 'Bearer nonsense', 'Basic abc']) {
        const req = h.http.get('/v1/fleet/operator');
        const res = await (header ? req.set('Authorization', header) : req);
        expect(res.status).toBe(401);
        expect(res.body.code).toBe('UNAUTHENTICATED');
        expect(res.headers['content-type']).toContain(
          'application/problem+json',
        );
      }
    });

    it('rejects expired tokens, foreign signatures and the wrong audience', async () => {
      const op = await h.seedOperator();
      const common = {
        roles: ['OPERATOR_ADMIN'],
        aud: 'fleetos-fleet' as const,
        operatorId: op.id,
      };
      const tokens = [
        await h.token({ ...common, expiresIn: '-1m' }),
        await h.token({
          ...common,
          key: (await generateKeyPair('ES256')).privateKey,
        }),
        await h.token({ ...common, aud: 'fleetos-web' }),
        await h.token({
          roles: ['PLATFORM_ADMIN'],
          aud: 'fleetos-admin',
          groups: ['SUPER_ADMIN'],
        }),
      ];
      for (const t of tokens) {
        await h.http
          .get('/v1/fleet/operator')
          .set('Authorization', `Bearer ${t}`)
          .expect(401);
      }
    });

    it('rejects a revoked session (Redis list written by Identity)', async () => {
      const op = await h.seedOperator();
      const auth = await h.operatorAdmin(op.id);
      await h.http
        .get('/v1/fleet/operator')
        .set('Authorization', auth)
        .expect(200);
      await h.redis.set('fleettest:revoked:sid:sid-1', '1', 'EX', 60);
      await h.http
        .get('/v1/fleet/operator')
        .set('Authorization', auth)
        .expect(401);
    });

    it('catalog routes need no token', async () => {
      await h.http.get('/v1/catalog/categories').expect(200);
      await h.http.get('/v1/catalog/locations').expect(200);
    });

    it('reports health and readiness', async () => {
      await h.http
        .get('/health')
        .expect(200, { status: 'ok', version: 'dev', commit: 'unknown' });
      await h.http.get('/health/ready').expect(200, { status: 'ok' });
    });
  });

  describe('permissions', () => {
    it('staff are read-only: writes answer 403 FORBIDDEN', async () => {
      const op = await h.seedOperator();
      const loc = await h.seedLocation(op.id);
      const vehicle = await h.seedVehicle(op.id, loc.id);
      const staff = await h.staff(op.id, [loc.id]);
      const writes: [string, string, object?][] = [
        ['patch', '/v1/fleet/operator', { name: 'x' }],
        ['post', '/v1/fleet/locations', {}],
        ['patch', `/v1/fleet/locations/${loc.id}`, { name: 'x' }],
        ['post', '/v1/fleet/vehicles', {}],
        ['patch', `/v1/fleet/vehicles/${vehicle.id}`, { make: 'x' }],
        ['post', `/v1/fleet/vehicles/${vehicle.id}/listing`],
        ['delete', `/v1/fleet/vehicles/${vehicle.id}/listing`],
        [
          'put',
          `/v1/fleet/vehicles/${vehicle.id}/status`,
          { status: 'RETIRED' },
        ],
        ['post', `/v1/fleet/vehicles/${vehicle.id}/photos`],
        ['post', `/v1/fleet/vehicles/${vehicle.id}/maintenance`, {}],
      ];
      for (const [method, path, body] of writes) {
        const res = await h.http[method as 'post'](path)
          .set('Authorization', staff)
          .send(body);
        expect([method, path, res.status]).toEqual([method, path, 403]);
        expect(res.body.code).toBe('FORBIDDEN');
      }
      for (const path of [
        '/v1/fleet/operator',
        '/v1/fleet/locations',
        `/v1/fleet/locations/${loc.id}`,
        '/v1/fleet/vehicles',
        `/v1/fleet/vehicles/${vehicle.id}`,
        `/v1/fleet/vehicles/${vehicle.id}/maintenance`,
      ]) {
        await h.http.get(path).set('Authorization', staff).expect(200);
      }
    });

    it('operator tokens cannot use admin routes, and admin groups gate them', async () => {
      const op = await h.seedOperator();
      await h.http
        .get('/v1/admin/operators')
        .set('Authorization', await h.operatorAdmin(op.id))
        .expect(401); // fleet token, admin audience required
      const support = await h.platformAdmin(['SUPPORT']);
      await h.http
        .get('/v1/admin/operators')
        .set('Authorization', support)
        .expect(200); // SUPPORT may read operators
      await h.http
        .post('/v1/admin/operators')
        .set('Authorization', support)
        .send({ name: 'X', contactEmail: 'x@example.com' })
        .expect(403);
      await h.http
        .post('/v1/admin/categories')
        .set('Authorization', support)
        .send({ name: 'T-x' })
        .expect(403);
    });

    it('a customer role grants nothing, even with a fleet audience', async () => {
      const op = await h.seedOperator();
      const auth = `Bearer ${await h.token({ roles: ['CUSTOMER'], aud: 'fleetos-fleet', operatorId: op.id })}`;
      await h.http
        .get('/v1/fleet/operator')
        .set('Authorization', auth)
        .expect(403);
    });
  });

  describe('operator activation (FR-ADM-004)', () => {
    it('INVITED becomes ACTIVE the first time an operator admin calls the fleet API', async () => {
      const created = await h.http
        .post('/v1/admin/operators')
        .set('Authorization', await h.platformAdmin())
        .send({ name: 'Demo Rentals', contactEmail: 'owner@demo.example' })
        .expect(201);
      expect(created.body.status).toBe('INVITED');
      const id = created.body.id as string;

      // Staff do not count; neither does the admin looking at it.
      await h.http
        .get('/v1/fleet/operator')
        .set('Authorization', await h.staff(id, []))
        .expect(200)
        .expect((r) => expect(r.body.status).toBe('INVITED'));
      const admin = await h.platformAdmin();
      const seen = await h.http
        .get(`/v1/admin/operators/${id}`)
        .set('Authorization', admin)
        .expect(200);
      expect(seen.body.status).toBe('INVITED');

      const first = await h.http
        .get('/v1/fleet/operator')
        .set('Authorization', await h.operatorAdmin(id))
        .expect(200);
      expect(first.body.status).toBe('ACTIVE');
      const after = await h.http
        .get(`/v1/admin/operators/${id}`)
        .set('Authorization', admin)
        .expect(200);
      expect(after.body.status).toBe('ACTIVE');

      await h.http
        .get('/v1/fleet/operator')
        .set('Authorization', await h.operatorAdmin(id))
        .expect(200);
      const audits = await h.prisma.auditRecord.findMany({
        where: { action: 'operator.activated', resourceId: id },
      });
      expect(audits).toHaveLength(1);
    });
  });

  it('audit records cannot be changed or deleted', async () => {
    await h.http
      .post('/v1/admin/operators')
      .set('Authorization', await h.platformAdmin())
      .send({ name: 'Demo Rentals', contactEmail: 'owner@demo.example' })
      .expect(201);
    expect(await h.prisma.auditRecord.count()).toBe(1);
    await expect(h.prisma.auditRecord.deleteMany({})).rejects.toThrow(
      /insert-only/,
    );
    await expect(
      h.prisma.auditRecord.updateMany({ data: { action: 'x' } }),
    ).rejects.toThrow(/insert-only/);
  });
});
