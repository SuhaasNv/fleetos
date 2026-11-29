import {
  ADMIN_GROUPS,
  ADMIN_PERMISSIONS,
  GROUP_PERMISSIONS,
  ROLE_PERMISSIONS,
  assertOperatorAccess,
  hasPermission,
  permissionsOf,
} from './permissions';

const claims = (
  roles: string[],
  audience: string,
  groups: string[] = [],
  operatorId?: string,
) => ({ roles, audience, groups, ...(operatorId && { operatorId }) });

const admin = (...groups: string[]) =>
  claims(['PLATFORM_ADMIN'], 'fleetos-admin', groups);

describe('roles and permissions (FR-IAM-012)', () => {
  it('a customer holds no admin or operator permission', () => {
    const p = permissionsOf(claims(['CUSTOMER'], 'fleetos-web'));
    for (const name of ADMIN_PERMISSIONS) expect(p.has(name)).toBe(false);
    expect(p.has('operator:manage')).toBe(false);
    expect(p.has('bookings:own')).toBe(true);
    expect(p.has('account:manage')).toBe(true);
  });

  it('no customer or operator role is mapped to an admin permission', () => {
    for (const role of [
      'CUSTOMER',
      'OPERATOR_ADMIN',
      'OPERATOR_STAFF',
    ] as const) {
      for (const name of ROLE_PERMISSIONS[role]) {
        expect(ADMIN_PERMISSIONS as readonly string[]).not.toContain(name);
      }
    }
  });

  it('claims cannot lift a token above its audience', () => {
    const inWebToken = claims(['PLATFORM_ADMIN'], 'fleetos-web', [
      'SUPER_ADMIN',
    ]);
    expect(hasPermission(inWebToken, 'users:manage')).toBe(false);
    expect(hasPermission(admin('SUPER_ADMIN'), 'users:manage')).toBe(true);
    // Groups without the PLATFORM_ADMIN role grant nothing either.
    const groupsOnly = claims(['CUSTOMER'], 'fleetos-admin', ['SUPER_ADMIN']);
    expect(hasPermission(groupsOnly, 'users:manage')).toBe(false);
  });

  it('groups follow the access table', () => {
    expect(hasPermission(admin('SUPPORT'), 'users:support')).toBe(true);
    expect(hasPermission(admin('SUPPORT'), 'users:manage')).toBe(false);
    expect(hasPermission(admin('SUPPORT'), 'payments:manage')).toBe(false);
    expect(hasPermission(admin('FINANCE'), 'payments:manage')).toBe(true);
    expect(hasPermission(admin('FINANCE'), 'operators:manage')).toBe(false);
    expect(hasPermission(admin('OPERATIONS'), 'operators:manage')).toBe(true);
    expect(hasPermission(admin('OPERATIONS'), 'payments:manage')).toBe(false);
    expect(hasPermission(admin('SUPER_ADMIN'), 'admin-accounts:manage')).toBe(
      true,
    );
    for (const group of ADMIN_GROUPS) {
      if (group !== 'SUPER_ADMIN') {
        expect(GROUP_PERMISSIONS[group]).not.toContain('admin-accounts:manage');
      }
    }
  });

  it('several groups add up; an admin without groups can only look around', () => {
    const both = admin('SUPPORT', 'FINANCE');
    expect(hasPermission(both, 'users:support')).toBe(true);
    expect(hasPermission(both, 'payments:manage')).toBe(true);
    expect(hasPermission(admin(), 'overview:read')).toBe(true);
    expect(hasPermission(admin(), 'users:read')).toBe(false);
  });

  it('operator roles work in the fleet audience only', () => {
    const fleet = (role: string) => claims([role], 'fleetos-fleet');
    expect(
      hasPermission(fleet('OPERATOR_ADMIN'), 'fleet:manage-operator'),
    ).toBe(true);
    expect(
      hasPermission(fleet('OPERATOR_STAFF'), 'fleet:manage-operator'),
    ).toBe(false);
    expect(
      hasPermission(
        claims(['OPERATOR_ADMIN'], 'fleetos-web'),
        'fleet:manage-operator',
      ),
    ).toBe(false);
  });
});

describe('operator scoping (NFR-SEC-005)', () => {
  const op = claims(['OPERATOR_ADMIN'], 'fleetos-fleet', [], 'op-1');
  const notFound = expect.objectContaining({ status: 404, code: 'NOT_FOUND' });

  it('lets the same operator and a platform admin through', () => {
    expect(() => assertOperatorAccess(op, 'op-1')).not.toThrow();
    expect(() => assertOperatorAccess(admin('SUPPORT'), 'op-1')).not.toThrow();
  });

  it('answers 404, never 403, for another operator, a customer or the wrong app', () => {
    expect(() => assertOperatorAccess(op, 'op-2')).toThrow(notFound);
    expect(() =>
      assertOperatorAccess(claims(['CUSTOMER'], 'fleetos-web'), 'op-1'),
    ).toThrow(notFound);
    expect(() =>
      assertOperatorAccess({ ...op, audience: 'fleetos-web' }, 'op-1'),
    ).toThrow(notFound);
    expect(() =>
      assertOperatorAccess(claims(['OPERATOR_ADMIN'], 'fleetos-fleet'), 'op-1'),
    ).toThrow(notFound);
  });
});
