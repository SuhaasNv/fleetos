import { v7 as uuidv7 } from 'uuid';
import {
  type Harness,
  OTHER_PASSWORD,
  STRONG_PASSWORD,
  signedInUser,
  startHarness,
  tokenFromLink,
} from './test/harness';
import { ACCOUNT_FAILURE_LIMIT } from './throttle.service';
import { TokenService } from './token.service';

const OP_A = uuidv7();
const OP_B = uuidv7();
const LOC_1 = uuidv7();
const LOC_2 = uuidv7();
const LOC_3 = uuidv7();
const IP = '203.0.113.77';

const claimsOf = (jwt: string): Record<string, unknown> =>
  JSON.parse(Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString());

describe('identity: operator and staff invitations (integration)', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await startHarness();
  });
  afterAll(async () => {
    await h.close();
  });
  beforeEach(async () => {
    await h.reset();
    admin = null;
  });
  let admin: string | null = null;

  /** A platform admin token (OPERATIONS group). Admin sign-in itself is covered by the MFA suite. */
  async function adminBearer(): Promise<string> {
    if (admin) return admin;
    const user = await h.prisma.user.create({
      data: {
        id: uuidv7(),
        email: 'root@example.com',
        fullName: 'Priya Root',
        roles: { create: { role: 'PLATFORM_ADMIN' } },
      },
    });
    const jwt = await h.app.get(TokenService).sign({
      userId: user.id,
      sid: uuidv7(),
      roles: ['PLATFORM_ADMIN'],
      groups: ['OPERATIONS'],
      audience: 'fleetos-admin',
    });
    admin = `Bearer ${jwt}`;
    return admin;
  }

  const inviteOperator = (
    admin: string,
    operatorId: string,
    email: string,
    operatorName = 'Lion City Rentals',
  ) =>
    h.http
      .post(`/v1/admin/operators/${operatorId}/invitations`)
      .set('Authorization', admin)
      .send({ email, fullName: 'Olivia Operator', operatorName });

  const inviteStaff = (
    bearer: string,
    email: string,
    locationIds: string[],
    operatorName = 'Lion City Rentals',
  ) =>
    h.http
      .post('/v1/fleet/staff/invitations')
      .set('Authorization', bearer)
      .send({ email, fullName: 'Sam Staff', operatorName, locationIds });

  const accept = (token: string, password = STRONG_PASSWORD) =>
    h.http
      .post('/v1/auth/invitations/accept')
      .set('X-Forwarded-For', IP)
      .send({ token, fullName: 'Invited Person', password });

  const fleetLogin = (email: string, password = STRONG_PASSWORD) =>
    h.http
      .post('/v1/auth/login')
      .set('X-Forwarded-For', IP)
      .send({ email, password, client: 'fleet' });

  /** The link token of the nth email of a template, and the address it was sent to. */
  async function lastInvite(template: string, count = 1) {
    const email = await h.notification.waitFor(template, count);
    return { token: tokenFromLink(email), to: email.recipientEmail, email };
  }

  /** Invites an operator admin, accepts, signs in to the fleet app. */
  async function operatorAdmin(
    operatorId: string,
    email: string,
    operatorName = 'Lion City Rentals',
  ) {
    const nth = h.notification.count('operator-invitation') + 1;
    await inviteOperator(
      await adminBearer(),
      operatorId,
      email,
      operatorName,
    ).expect(201);
    const { token } = await lastInvite('operator-invitation', nth);
    await accept(token).expect(204);
    const login = await fleetLogin(email).expect(200);
    return {
      bearer: `Bearer ${login.body.accessToken as string}`,
      userId: login.body.user.id as string,
    };
  }

  /** Operator admin invites staff, who accept and sign in. */
  async function staffMember(
    adminBearerValue: string,
    email: string,
    locationIds: string[],
  ) {
    const nth = h.notification.count('staff-invitation') + 1;
    await inviteStaff(adminBearerValue, email, locationIds).expect(201);
    const { token } = await lastInvite('staff-invitation', nth);
    await accept(token).expect(204);
    const login = await fleetLogin(email).expect(200);
    return {
      bearer: `Bearer ${login.body.accessToken as string}`,
      userId: login.body.user.id as string,
      token,
    };
  }

  describe('operator admin invitation', () => {
    it('is emailed with a 72-hour link, previewed, accepted once, and the person signs in to the fleet app with opr', async () => {
      const admin = await adminBearer();
      const res = await inviteOperator(
        admin,
        OP_A,
        'Olivia@Example.com',
      ).expect(201);
      expect(res.body).toEqual({
        id: expect.any(String),
        email: 'olivia@example.com',
        role: 'OPERATOR_ADMIN',
        expiresAt: expect.any(String),
      });
      expect(JSON.stringify(res.body)).not.toMatch(/token/i);

      const { token, to, email } = await lastInvite('operator-invitation');
      expect(to).toBe('olivia@example.com');
      expect(email.recipientUserId).toBeUndefined();
      expect(email.data).toMatchObject({
        operatorName: 'Lion City Rentals',
        role: 'OPERATOR_ADMIN',
      });
      expect(
        email.data.link?.startsWith(
          'http://localhost:5174/accept-invitation?token=',
        ),
      ).toBe(true);
      const hours =
        (new Date(email.data.expiresAt ?? '').getTime() - Date.now()) /
        3_600_000;
      expect(hours).toBeGreaterThan(71.9);
      expect(hours).toBeLessThanOrEqual(72);

      // Only the hash is stored.
      const row = await h.prisma.invitation.findFirstOrThrow();
      expect(row.tokenHash).not.toBe(token);
      expect(row).toMatchObject({ operatorId: OP_A, role: 'OPERATOR_ADMIN' });

      const preview = await h.http
        .get(`/v1/auth/invitations/${token}`)
        .expect(200);
      expect(preview.body).toEqual({
        operatorName: 'Lion City Rentals',
        role: 'OPERATOR_ADMIN',
        email: 'olivia@example.com',
        expiresAt: email.data.expiresAt,
      });

      await accept(token).expect(204);
      const user = await h.prisma.user.findUniqueOrThrow({
        where: { email: 'olivia@example.com' },
        include: { roles: true },
      });
      expect(user.emailVerifiedAt).not.toBeNull();
      expect(user.fullName).toBe('Invited Person');
      expect(user.roles).toEqual([
        { userId: user.id, role: 'OPERATOR_ADMIN', operatorId: OP_A },
      ]);

      const login = await fleetLogin('olivia@example.com').expect(200);
      const claims = claimsOf(login.body.accessToken as string);
      expect(claims).toMatchObject({
        aud: 'fleetos-fleet',
        opr: OP_A,
        roles: ['OPERATOR_ADMIN'],
      });
      expect(claims.loc).toBeUndefined();
    });

    it('needs an admin token with operators:manage', async () => {
      await h.http
        .post(`/v1/admin/operators/${OP_A}/invitations`)
        .send({ email: 'a@example.com', fullName: 'A', operatorName: 'X' })
        .expect(401);
      const customer = await signedInUser(h, 'cust@example.com');
      await inviteOperator(customer.bearer, OP_A, 'a@example.com').expect(403);
      const op = await operatorAdmin(OP_B, 'olivia@example.com');
      await inviteOperator(op.bearer, OP_A, 'a@example.com').expect(403);
      expect(h.notification.count('operator-invitation')).toBe(1);
    });

    it('rejects a bad body or operator id with 422', async () => {
      const admin = await adminBearer();
      await inviteOperator(admin, 'not-a-uuid', 'a@example.com').expect(422);
      await inviteOperator(admin, OP_A, 'nope').expect(422);
    });

    it('a second invitation to the same email and operator revokes the first link', async () => {
      const admin = await adminBearer();
      await inviteOperator(admin, OP_A, 'olivia@example.com').expect(201);
      const first = await lastInvite('operator-invitation', 1);
      await inviteOperator(admin, OP_A, 'olivia@example.com').expect(201);
      const second = await lastInvite('operator-invitation', 2);
      expect(second.token).not.toBe(first.token);

      await h.http.get(`/v1/auth/invitations/${first.token}`).expect(404);
      await accept(first.token).expect(404);
      await h.http.get(`/v1/auth/invitations/${second.token}`).expect(200);
      await accept(second.token).expect(204);
    });
  });

  describe('staff invitation', () => {
    it('operator admin invites staff for two locations; the staff token carries both in loc; the operator comes from the admin token', async () => {
      const op = await operatorAdmin(OP_A, 'olivia@example.com');
      const res = await inviteStaff(op.bearer, 'Sam@example.com', [
        LOC_1,
        LOC_2,
        LOC_1,
      ]).expect(201);
      expect(res.body).toMatchObject({
        email: 'sam@example.com',
        role: 'OPERATOR_STAFF',
      });
      const { token, to, email } = await lastInvite('staff-invitation');
      expect(to).toBe('sam@example.com');
      expect(email.data.role).toBe('OPERATOR_STAFF');
      const row = await h.prisma.invitation.findFirstOrThrow({
        where: { role: 'OPERATOR_STAFF' },
      });
      expect(row.operatorId).toBe(OP_A);
      expect([...row.locationIds].sort()).toEqual([LOC_1, LOC_2].sort());

      await accept(token).expect(204);
      const login = await fleetLogin('sam@example.com').expect(200);
      const claims = claimsOf(login.body.accessToken as string);
      expect(claims).toMatchObject({
        aud: 'fleetos-fleet',
        opr: OP_A,
        roles: ['OPERATOR_STAFF'],
      });
      expect([...(claims.loc as string[])].sort()).toEqual(
        [LOC_1, LOC_2].sort(),
      );
    });

    it('is for operator admins only, needs at least one location', async () => {
      await inviteStaff('Bearer x', 'a@example.com', [LOC_1]).expect(401);
      const customer = await signedInUser(h, 'cust@example.com');
      await inviteStaff(customer.bearer, 'a@example.com', [LOC_1]).expect(403);
      const op = await operatorAdmin(OP_A, 'olivia@example.com');
      await inviteStaff(op.bearer, 'a@example.com', []).expect(422);
      await inviteStaff(op.bearer, 'a@example.com', ['nope']).expect(422);
      const staff = await staffMember(op.bearer, 'sam@example.com', [LOC_1]);
      await inviteStaff(staff.bearer, 'b@example.com', [LOC_1]).expect(403);
      await h.http
        .get('/v1/fleet/staff')
        .set('Authorization', staff.bearer)
        .expect(403);
    });

    it('lists staff with locations and pending invitations; patch changes locations', async () => {
      const op = await operatorAdmin(OP_A, 'olivia@example.com');
      const sam = await staffMember(op.bearer, 'sam@example.com', [
        LOC_1,
        LOC_2,
      ]);
      await inviteStaff(op.bearer, 'pat@example.com', [LOC_3]).expect(201);

      const list = await h.http
        .get('/v1/fleet/staff')
        .set('Authorization', op.bearer)
        .expect(200);
      expect(list.body.items).toHaveLength(1);
      expect(list.body.items[0]).toMatchObject({
        userId: sam.userId,
        email: 'sam@example.com',
        active: true,
      });
      expect([...list.body.items[0].locationIds].sort()).toEqual(
        [LOC_1, LOC_2].sort(),
      );
      expect(list.body.pendingInvitations).toEqual([
        {
          id: expect.any(String),
          email: 'pat@example.com',
          fullName: 'Sam Staff',
          locationIds: [LOC_3],
          expiresAt: expect.any(String),
        },
      ]);
      // The accepted invitation is no longer pending.
      expect(JSON.stringify(list.body)).not.toContain(sam.token);

      const patched = await h.http
        .patch(`/v1/fleet/staff/${sam.userId}`)
        .set('Authorization', op.bearer)
        .send({ locationIds: [LOC_3] })
        .expect(200);
      expect(patched.body).toMatchObject({
        active: true,
        locationIds: [LOC_3],
      });
      const relogin = await fleetLogin('sam@example.com').expect(200);
      expect(claimsOf(relogin.body.accessToken as string).loc).toEqual([LOC_3]);

      await h.http
        .patch(`/v1/fleet/staff/${sam.userId}`)
        .set('Authorization', op.bearer)
        .send({})
        .expect(422);
      await h.http
        .patch(`/v1/fleet/staff/${sam.userId}`)
        .set('Authorization', op.bearer)
        .send({ locationIds: [] })
        .expect(422);
    });

    it('changing locations ends fleet sessions at once; the new sign-in has the new loc', async () => {
      const op = await operatorAdmin(OP_A, 'olivia@example.com');
      const sam = await staffMember(op.bearer, 'sam@example.com', [
        LOC_1,
        LOC_2,
      ]);
      await h.http
        .patch(`/v1/fleet/staff/${sam.userId}`)
        .set('Authorization', op.bearer)
        .send({ locationIds: [LOC_2] })
        .expect(200);
      await h.http.get('/v1/me').set('Authorization', sam.bearer).expect(401);
      // The operator admin's own session is untouched.
      await h.http.get('/v1/me').set('Authorization', op.bearer).expect(200);
      const login = await fleetLogin('sam@example.com').expect(200);
      expect(claimsOf(login.body.accessToken as string).loc).toEqual([LOC_2]);
    });

    it('deactivating removes the role and locations, ends fleet sessions at once and blocks the fleet app', async () => {
      const op = await operatorAdmin(OP_A, 'olivia@example.com');
      const sam = await staffMember(op.bearer, 'sam@example.com', [LOC_1]);
      // Staff is also a customer on another device: that session must survive.
      const web = await h.http
        .post('/v1/auth/login')
        .set('X-Forwarded-For', IP)
        .send({
          email: 'sam@example.com',
          password: STRONG_PASSWORD,
          client: 'web',
        })
        .expect(200);

      await h.http.get('/v1/me').set('Authorization', sam.bearer).expect(200);
      const res = await h.http
        .patch(`/v1/fleet/staff/${sam.userId}`)
        .set('Authorization', op.bearer)
        .send({ active: false })
        .expect(200);
      expect(res.body).toMatchObject({ active: false, locationIds: [] });

      await h.http.get('/v1/me').set('Authorization', sam.bearer).expect(401);
      await fleetLogin('sam@example.com').expect(403);
      await h.http
        .get('/v1/me')
        .set('Authorization', `Bearer ${web.body.accessToken as string}`)
        .expect(200);
      expect(
        await h.prisma.staffLocation.count({ where: { userId: sam.userId } }),
      ).toBe(0);
      const list = await h.http
        .get('/v1/fleet/staff')
        .set('Authorization', op.bearer)
        .expect(200);
      expect(list.body.items).toEqual([]);
      // Already deactivated: not staff of this operator any more.
      await h.http
        .patch(`/v1/fleet/staff/${sam.userId}`)
        .set('Authorization', op.bearer)
        .send({ active: false })
        .expect(404);
    });

    it("another operator's admin cannot list, patch or deactivate your staff, and invites go into their own operator", async () => {
      const a = await operatorAdmin(OP_A, 'olivia@example.com');
      const sam = await staffMember(a.bearer, 'sam@example.com', [LOC_1]);
      const b = await operatorAdmin(OP_B, 'bob@example.com', 'Merlion Cars');

      const list = await h.http
        .get('/v1/fleet/staff')
        .set('Authorization', b.bearer)
        .expect(200);
      expect(list.body).toEqual({ items: [], pendingInvitations: [] });
      for (const body of [{ locationIds: [LOC_2] }, { active: false }]) {
        await h.http
          .patch(`/v1/fleet/staff/${sam.userId}`)
          .set('Authorization', b.bearer)
          .send(body)
          .expect(404);
      }
      await h.http
        .patch('/v1/fleet/staff/not-a-uuid')
        .set('Authorization', b.bearer)
        .send({ active: false })
        .expect(404);
      await h.http
        .patch(`/v1/fleet/staff/${uuidv7()}`)
        .set('Authorization', b.bearer)
        .send({ active: false })
        .expect(404);
      // Untouched.
      const still = await fleetLogin('sam@example.com').expect(200);
      expect(claimsOf(still.body.accessToken as string).loc).toEqual([LOC_1]);

      // B invites into B, whatever the body says.
      await h.http
        .post('/v1/fleet/staff/invitations')
        .set('Authorization', b.bearer)
        .send({
          email: 'kim@example.com',
          fullName: 'Kim',
          operatorName: 'Merlion Cars',
          locationIds: [LOC_2],
          operatorId: OP_A,
        })
        .expect(201);
      const row = await h.prisma.invitation.findFirstOrThrow({
        where: { email: 'kim@example.com' },
      });
      expect(row.operatorId).toBe(OP_B);
    });
  });

  describe('invalid links', () => {
    it('unknown, malformed, expired and reused tokens are 404 for preview and accept', async () => {
      const admin = await adminBearer();
      await inviteOperator(admin, OP_A, 'olivia@example.com').expect(201);
      const { token } = await lastInvite('operator-invitation');

      await h.http.get(`/v1/auth/invitations/${'x'.repeat(43)}`).expect(404);
      await h.http.get('/v1/auth/invitations/short').expect(404);
      await accept('x'.repeat(43)).expect(404);

      await h.prisma.invitation.updateMany({
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      await h.http.get(`/v1/auth/invitations/${token}`).expect(404);
      await accept(token).expect(404);
      expect(
        await h.prisma.user.count({ where: { email: 'olivia@example.com' } }),
      ).toBe(0);

      await inviteOperator(admin, OP_A, 'olivia@example.com').expect(201);
      const fresh = await lastInvite('operator-invitation', 2);
      await accept(fresh.token).expect(204);
      await accept(fresh.token).expect(404);
      await h.http.get(`/v1/auth/invitations/${fresh.token}`).expect(404);
    });

    it('a weak password for a new account is 422 and leaves the invitation usable', async () => {
      const admin = await adminBearer();
      await inviteOperator(admin, OP_A, 'olivia@example.com').expect(201);
      const { token } = await lastInvite('operator-invitation');
      const res = await accept(token, 'short').expect(422);
      expect(res.body.errors[0]).toMatchObject({ field: 'password' });
      await accept(token).expect(204);
    });
  });

  describe('someone who already has an account', () => {
    it('needs that account password: wrong is 401, counts toward the sign-in throttle, and the link survives; the right one adds the role', async () => {
      const op = await operatorAdmin(OP_A, 'olivia@example.com');
      await signedInUser(h, 'sam@example.com');
      await inviteStaff(op.bearer, 'sam@example.com', [LOC_1, LOC_2]).expect(
        201,
      );
      const { token } = await lastInvite('staff-invitation');

      const wrong = await accept(token, OTHER_PASSWORD).expect(401);
      expect(wrong.body.code).toBe('INVALID_CREDENTIALS');
      expect(
        await h.prisma.roleAssignment.count({
          where: { role: 'OPERATOR_STAFF' },
        }),
      ).toBe(0);

      await accept(token).expect(204);
      const user = await h.prisma.user.findUniqueOrThrow({
        where: { email: 'sam@example.com' },
        include: { roles: true, staffLocations: true },
      });
      expect(user.roles.map((r) => r.role).sort()).toEqual([
        'CUSTOMER',
        'OPERATOR_STAFF',
      ]);
      expect(user.fullName).toBe('Ada Lovelace'); // the existing profile is not overwritten
      expect(user.staffLocations).toHaveLength(2);
      const login = await fleetLogin('sam@example.com').expect(200);
      expect(claimsOf(login.body.accessToken as string)).toMatchObject({
        opr: OP_A,
      });
    });

    it('guessing the password through the link is throttled like sign-in', async () => {
      const op = await operatorAdmin(OP_A, 'olivia@example.com');
      await signedInUser(h, 'sam@example.com');
      await inviteStaff(op.bearer, 'sam@example.com', [LOC_1]).expect(201);
      const { token } = await lastInvite('staff-invitation');
      for (let i = 0; i < ACCOUNT_FAILURE_LIMIT; i++) {
        await accept(token, OTHER_PASSWORD).expect(401);
      }
      const blocked = await accept(token).expect(429);
      expect(blocked.body.code).toBe('SIGN_IN_BLOCKED');
      expect(blocked.headers['retry-after']).toBeDefined();
    });

    it('an account that belongs to another operator is a 409 and the link survives', async () => {
      const a = await operatorAdmin(OP_A, 'olivia@example.com');
      await staffMember(a.bearer, 'sam@example.com', [LOC_1]);
      const b = await operatorAdmin(OP_B, 'bob@example.com', 'Merlion Cars');
      await inviteStaff(
        b.bearer,
        'sam@example.com',
        [LOC_2],
        'Merlion Cars',
      ).expect(201);
      const { token } = await lastInvite('staff-invitation', 2);
      await accept(token).expect(409);
      await h.http.get(`/v1/auth/invitations/${token}`).expect(200);
    });
  });

  it('audits creation and acceptance without storing an email address', async () => {
    const admin = await adminBearer();
    await inviteOperator(admin, OP_A, 'olivia@example.com').expect(201);
    const { token } = await lastInvite('operator-invitation');
    await accept(token).expect(204);
    const records = await h.prisma.auditRecord.findMany({
      where: { action: { startsWith: 'invitation.' } },
      orderBy: { occurredAt: 'asc' },
    });
    expect(records.map((r) => [r.action, r.resourceType])).toEqual([
      ['invitation.created', 'invitation'],
      ['invitation.accepted', 'invitation'],
    ]);
    expect(JSON.stringify(records)).not.toContain('olivia@example.com');
    expect(JSON.stringify(records)).not.toContain(token);
  });
});
