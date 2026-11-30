import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  SetMetadata,
  UseGuards,
  applyDecorators,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { problem } from '@fleetos/nest-kit';
import type { AuthClaims } from './claims';

/**
 * Roles, admin groups and the permissions they grant (FR-IAM-012, admin-dashboard.md section 2).
 * One map, in code. Permission names are `area:action`; the `-own` and `-operator` forms are limited
 * to the caller's own data or operator (see `assertOperatorAccess`).
 */
const SHARED_PERMISSIONS = [
  // Every signed-in person.
  'account:manage',
  // Customers.
  'bookings:own',
  'reviews:write-own',
  // Operators.
  'operator:manage',
  'fleet:manage-operator',
  'bookings:manage-operator',
  'bookings:handover-operator',
  'staff:manage-operator',
  'reports:operator',
  'operator:staff',
] as const;
/** Platform admin permissions, by module. */
export const ADMIN_PERMISSIONS = [
  'overview:read',
  'search:read',
  'users:read',
  'users:support',
  'users:manage',
  'operators:read',
  'operators:manage',
  'categories:manage',
  'fleet:read',
  'fleet:manage',
  'bookings:read',
  'bookings:note',
  'bookings:cancel-by-policy',
  'bookings:manage',
  'payments:read-status',
  'payments:read',
  'payments:manage',
  'reviews:read',
  'reviews:moderate',
  'notifications:read',
  'notifications:resend',
  'platform:read-health',
  'platform:manage',
  'config:read',
  'audit:read-own',
  'audit:read-finance',
  'audit:read-all',
  'audit:export',
  'reports:support',
  'reports:finance',
  'reports:operations',
  'reports:all',
  'admin-accounts:manage',
] as const;
export const PERMISSIONS = [...SHARED_PERMISSIONS, ...ADMIN_PERMISSIONS];
export type Permission = (typeof PERMISSIONS)[number];

export const ROLES = [
  'CUSTOMER',
  'OPERATOR_ADMIN',
  'OPERATOR_STAFF',
  'PLATFORM_ADMIN',
] as const;
export const ADMIN_GROUPS = [
  'SUPPORT',
  'FINANCE',
  'OPERATIONS',
  'SUPER_ADMIN',
] as const;
export type AdminGroup = (typeof ADMIN_GROUPS)[number];

/** Which token audience a role is valid in: a customer token never carries admin power, whatever its claims say. */
const ROLE_AUDIENCE: Record<string, string> = {
  CUSTOMER: 'fleetos-web',
  OPERATOR_ADMIN: 'fleetos-fleet',
  OPERATOR_STAFF: 'fleetos-fleet',
  PLATFORM_ADMIN: 'fleetos-admin',
};

const READ_ALL: Permission[] = [
  'overview:read',
  'search:read',
  'users:read',
  'operators:read',
  'fleet:read',
  'bookings:read',
  'reviews:read',
  'notifications:read',
  'platform:read-health',
  'config:read',
];

export const ROLE_PERMISSIONS: Record<
  (typeof ROLES)[number],
  readonly Permission[]
> = {
  CUSTOMER: ['bookings:own', 'reviews:write-own'],
  OPERATOR_ADMIN: [
    'fleet:read',
    'fleet:manage',
    'operator:staff',
    'operator:manage',
    'fleet:manage-operator',
    'bookings:manage-operator',
    'bookings:handover-operator',
    'staff:manage-operator',
    'reports:operator',
  ],
  OPERATOR_STAFF: [
    'fleet:read',
    'bookings:manage-operator',
    'bookings:handover-operator',
  ],
  // A platform admin on its own can sign in and look around; real power comes from the groups.
  PLATFORM_ADMIN: ['overview:read', 'search:read', 'audit:read-own'],
};

export const GROUP_PERMISSIONS: Record<AdminGroup, readonly Permission[]> = {
  SUPPORT: [
    ...READ_ALL,
    'users:support',
    'bookings:note',
    'notifications:resend',
    'payments:read-status',
    'reviews:moderate',
    'reports:support',
  ],
  FINANCE: [
    ...READ_ALL,
    'bookings:note',
    'payments:read',
    'payments:manage',
    'audit:read-finance',
    'reports:finance',
  ],
  OPERATIONS: [
    ...READ_ALL,
    'operators:manage',
    'categories:manage',
    'fleet:manage',
    'bookings:cancel-by-policy',
    'payments:read',
    'reviews:moderate',
    'platform:manage',
    'audit:read-all',
    'reports:operations',
  ],
  SUPER_ADMIN: ADMIN_PERMISSIONS,
};

/** Every permission the verified claims grant. Roles outside their own audience grant nothing. */
export function permissionsOf(
  claims: Pick<AuthClaims, 'roles' | 'groups' | 'audience'>,
): Set<Permission> {
  const granted = new Set<Permission>(['account:manage']);
  for (const role of claims.roles) {
    if (ROLE_AUDIENCE[role] !== claims.audience) continue;
    for (const p of ROLE_PERMISSIONS[role as (typeof ROLES)[number]] ?? []) {
      granted.add(p);
    }
    if (role !== 'PLATFORM_ADMIN') continue;
    for (const group of claims.groups) {
      for (const p of GROUP_PERMISSIONS[group as AdminGroup] ?? []) {
        granted.add(p);
      }
    }
  }
  return granted;
}

export const hasPermission = (
  claims: Pick<AuthClaims, 'roles' | 'groups' | 'audience'>,
  permission: Permission,
): boolean => permissionsOf(claims).has(permission);

/**
 * Operator scoping (NFR-SEC-005): an operator may touch only its own operator's resources, and
 * anything else looks like it does not exist. Platform admins (with their admin token) pass.
 */
export function assertOperatorAccess(
  claims: Pick<AuthClaims, 'roles' | 'audience' | 'operatorId'>,
  resourceOperatorId: string,
): void {
  const admin =
    claims.roles.includes('PLATFORM_ADMIN') &&
    claims.audience === 'fleetos-admin';
  const operator =
    claims.operatorId === resourceOperatorId &&
    claims.audience === 'fleetos-fleet';
  if (!admin && !operator) throw problem('NOT_FOUND', 404, 'Not found');
}

/**
 * Location scoping (NFR-SEC-005): staff may touch only their assigned locations (`loc`); anything
 * else looks like it does not exist. Operator admins and platform admins pass; the caller still
 * checks that the location belongs to the operator (`assertOperatorAccess`).
 */
export function assertLocationAccess(
  claims: Pick<AuthClaims, 'roles' | 'audience' | 'locationIds'>,
  locationId: string,
): void {
  const admin =
    claims.roles.includes('PLATFORM_ADMIN') &&
    claims.audience === 'fleetos-admin';
  const operatorAdmin =
    claims.roles.includes('OPERATOR_ADMIN') &&
    claims.audience === 'fleetos-fleet';
  const staff =
    claims.roles.includes('OPERATOR_STAFF') &&
    claims.audience === 'fleetos-fleet' &&
    (claims.locationIds ?? []).includes(locationId);
  if (!admin && !operatorAdmin && !staff) {
    throw problem('NOT_FOUND', 404, 'Not found');
  }
}

const PERMISSION_KEY = 'fleetos:permission';

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const needed = this.reflector.getAllAndOverride<Permission | undefined>(
      PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );
    const claims = context
      .switchToHttp()
      .getRequest<{ auth?: AuthClaims }>().auth;
    if (!claims) {
      throw problem('UNAUTHENTICATED', 401, 'Authentication required');
    }
    if (needed && !hasPermission(claims, needed)) {
      throw problem('FORBIDDEN', 403, 'Not allowed');
    }
    return true;
  }
}

/**
 * Requires the permission on a controller or a route. The claims must already be on the request:
 * put an authentication guard (`JwksAuthGuard`, or Identity's own) on the controller so it runs first.
 */
export const RequirePermission = (permission: Permission) =>
  applyDecorators(
    SetMetadata(PERMISSION_KEY, permission),
    UseGuards(PermissionGuard),
  );
