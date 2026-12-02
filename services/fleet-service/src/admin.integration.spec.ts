import { type Harness, startHarness } from './test/harness';

describe('platform admin: operators and categories', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await startHarness();
  });
  afterAll(() => h.close());
  beforeEach(() => h.reset());

  describe('operators (FR-ADM-004)', () => {
    it('creates an INVITED operator, lists with pagination and reads one', async () => {
      const auth = await h.platformAdmin();
      const created = await h.http
        .post('/v1/admin/operators')
        .set('Authorization', auth)
        .send({
          name: 'Demo Rentals',
          contactEmail: 'owner@demo.example',
          contactPhone: '+65 6000 0000',
        })
        .expect(201);
      expect(created.body).toMatchObject({
        name: 'Demo Rentals',
        status: 'INVITED',
        contactEmail: 'owner@demo.example',
        contactPhone: '+65 6000 0000',
        turnaroundBufferMinutes: 120,
      });
      expect(created.body.createdAt).toEqual(expect.any(String));
      await h.http
        .post('/v1/admin/operators')
        .set('Authorization', auth)
        .send({ name: 'Second', contactEmail: 'b@example.com' })
        .expect(201);
      await h.http
        .post('/v1/admin/operators')
        .set('Authorization', auth)
        .send({ name: 'Third', contactEmail: 'c@example.com' })
        .expect(201);

      const first = await h.http
        .get('/v1/admin/operators?limit=2')
        .set('Authorization', auth)
        .expect(200);
      expect(first.body.items.map((o: { name: string }) => o.name)).toEqual([
        'Third',
        'Second',
      ]);
      const second = await h.http
        .get(`/v1/admin/operators?limit=2&cursor=${first.body.nextCursor}`)
        .set('Authorization', auth)
        .expect(200);
      expect(second.body.items.map((o: { name: string }) => o.name)).toEqual([
        'Demo Rentals',
      ]);
      expect(second.body.nextCursor).toBeNull();

      const one = await h.http
        .get(`/v1/admin/operators/${created.body.id}`)
        .set('Authorization', auth)
        .expect(200);
      expect(one.body.id).toBe(created.body.id);
      await h.http
        .get('/v1/admin/operators/01940000-0000-7000-8000-0000000000ff')
        .set('Authorization', auth)
        .expect(404);
      await h.http
        .get('/v1/admin/operators/nope')
        .set('Authorization', auth)
        .expect(404);
      const audit = await h.prisma.auditRecord.findFirstOrThrow({
        where: { action: 'operator.created', resourceId: created.body.id },
      });
      expect(audit.adminGroup).toBe('OPERATIONS');
    });

    it('validates name and email', async () => {
      const auth = await h.platformAdmin();
      for (const body of [
        { name: '', contactEmail: 'a@example.com' },
        { name: 'X', contactEmail: 'not-an-email' },
        { name: 'X' },
      ]) {
        const res = await h.http
          .post('/v1/admin/operators')
          .set('Authorization', auth)
          .send(body)
          .expect(422);
        expect(res.body.code).toBe('VALIDATION_FAILED');
      }
    });
  });

  describe('categories (FR-FLT-007)', () => {
    it('serves the seeded categories publicly, in display order', async () => {
      const res = await h.http.get('/v1/catalog/categories').expect(200);
      expect(res.body.items.map((c: { name: string }) => c.name)).toEqual([
        'Economy',
        'Compact',
        'Sedan',
        'SUV',
        'MPV',
        'Premium',
        'Van',
      ]);
      expect(res.body.items[0]).toMatchObject({
        id: expect.any(String),
        name: 'Economy',
      });
    });

    it('creates, renames and reorders; refuses duplicate names', async () => {
      const auth = await h.platformAdmin();
      const created = await h.http
        .post('/v1/admin/categories')
        .set('Authorization', auth)
        .send({
          name: 'T-Convertible',
          description: 'Open top',
          displayOrder: 99,
        })
        .expect(201);
      expect(created.body).toMatchObject({
        name: 'T-Convertible',
        displayOrder: 99,
      });
      await h.http
        .post('/v1/admin/categories')
        .set('Authorization', auth)
        .send({ name: 'T-Convertible' })
        .expect(409)
        .expect((r) => expect(r.body.code).toBe('CATEGORY_NAME_TAKEN'));
      const patched = await h.http
        .patch(`/v1/admin/categories/${created.body.id}`)
        .set('Authorization', auth)
        .send({ name: 'T-Cabrio', displayOrder: 0 })
        .expect(200);
      expect(patched.body).toMatchObject({ name: 'T-Cabrio', displayOrder: 0 });
      await h.http
        .patch(`/v1/admin/categories/${created.body.id}`)
        .set('Authorization', auth)
        .send({ name: 'Sedan' })
        .expect(409);
      await h.http
        .patch('/v1/admin/categories/01940000-0000-7000-8000-0000000000ff')
        .set('Authorization', auth)
        .send({ name: 'T-x' })
        .expect(404);
      const list = await h.http
        .get('/v1/admin/categories')
        .set('Authorization', auth)
        .expect(200);
      expect(list.body.items).toHaveLength(8);
      expect(
        await h.prisma.auditRecord.count({
          where: { action: 'category.created' },
        }),
      ).toBe(1);
    });

    it('deletes an unused category but never one that vehicles use', async () => {
      const auth = await h.platformAdmin();
      const unused = await h.http
        .post('/v1/admin/categories')
        .set('Authorization', auth)
        .send({ name: 'T-Unused' })
        .expect(201);
      await h.http
        .delete(`/v1/admin/categories/${unused.body.id}`)
        .set('Authorization', auth)
        .expect(204);
      await h.http
        .delete(`/v1/admin/categories/${unused.body.id}`)
        .set('Authorization', auth)
        .expect(404);

      const op = await h.seedOperator();
      const loc = await h.seedLocation(op.id);
      const inUse = await h.http
        .post('/v1/admin/categories')
        .set('Authorization', auth)
        .send({ name: 'T-InUse' })
        .expect(201);
      await h.seedVehicle(op.id, loc.id, { categoryId: inUse.body.id });
      const res = await h.http
        .delete(`/v1/admin/categories/${inUse.body.id}`)
        .set('Authorization', auth)
        .expect(409);
      expect(res.body.code).toBe('CATEGORY_IN_USE');
      const still = await h.http.get('/v1/catalog/categories').expect(200);
      expect(still.body.items.map((c: { name: string }) => c.name)).toContain(
        'T-InUse',
      );
    });
  });
});
