import { Inject, Injectable } from '@nestjs/common';
import { problem } from '@fleetos/nest-kit';
import { v7 as uuidv7 } from 'uuid';
import { AuditService } from './audit.service';
import { AuthService } from './auth.service';
import { CONFIG, type Config } from './config';
import { EmailService } from './email.service';
import { Prisma } from '../generated/prisma';
import { PrismaService } from './infra';
import { PasswordService, passwordSchema } from './password.service';
import type { AcceptInvitationInput, UpdateStaffInput } from './schemas';
import { type RequestMeta, SessionService, ipPrefix } from './session.service';
import { ThrottleService } from './throttle.service';
import { audienceOf, hashToken, newOpaqueToken } from './token.service';

const INVITATION_TTL_MS = 72 * 3_600_000; // RULE-39

export type InvitationRole = 'OPERATOR_ADMIN' | 'OPERATOR_STAFF';

const notFound = () =>
  problem('NOT_FOUND', 404, 'This invitation is invalid or has expired');

@Injectable()
export class InvitationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly throttle: ThrottleService,
    private readonly email: EmailService,
    private readonly audit: AuditService,
    private readonly auth: AuthService,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  /** Invites one person; an older open invitation of the same email, operator and role is revoked. */
  async invite(
    actorId: string,
    operatorId: string,
    role: InvitationRole,
    input: {
      email: string;
      fullName: string;
      operatorName: string;
      locationIds?: string[];
    },
  ) {
    const { token, hash } = newOpaqueToken();
    const id = uuidv7();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + INVITATION_TTL_MS);
    const locationIds = [...new Set(input.locationIds ?? [])];
    await this.prisma.$transaction(async (tx) => {
      await tx.invitation.updateMany({
        where: {
          operatorId,
          email: input.email,
          role,
          acceptedAt: null,
          revokedAt: null,
        },
        data: { revokedAt: now },
      });
      await tx.invitation.create({
        data: {
          id,
          email: input.email,
          fullName: input.fullName,
          operatorId,
          operatorName: input.operatorName,
          role,
          locationIds,
          tokenHash: hash,
          invitedBy: actorId,
          expiresAt,
        },
      });
      await this.audit.record(
        {
          action: 'invitation.created',
          userId: actorId,
          resource: { type: 'invitation', id },
          changes: { operatorId, role, locationIds },
        },
        tx,
      );
    });
    this.email.sendInvitation(
      role === 'OPERATOR_ADMIN' ? 'operator-invitation' : 'staff-invitation',
      input.email,
      {
        link: `${this.config.FLEET_WEB_BASE_URL.replace(/\/$/, '')}/accept-invitation?token=${token}`,
        operatorName: input.operatorName,
        role,
        expiresAt: expiresAt.toISOString(),
      },
    );
    return {
      id,
      email: input.email,
      role,
      expiresAt: expiresAt.toISOString(),
    };
  }

  async preview(token: string) {
    const inv = await this.usable(hashToken(token));
    return {
      operatorName: inv.operatorName,
      role: inv.role as InvitationRole,
      email: inv.email,
      expiresAt: inv.expiresAt.toISOString(),
    };
  }

  async accept(input: AcceptInvitationInput, meta: RequestMeta): Promise<void> {
    const hash = hashToken(input.token);
    const inv = await this.usable(hash);
    // Same throttle as sign-in: a wrong password here is a password guess against an existing account.
    await this.throttle.assertAllowed(inv.email, meta.ip);
    const existing = await this.prisma.user.findUnique({
      where: { email: inv.email },
      include: { roles: true },
    });
    let passwordHash: string | undefined;
    if (existing) {
      // Same work for a wrong password and for an account without one, as in login.
      let valid = false;
      if (existing.passwordHash) {
        valid = await this.passwords.verify(
          existing.passwordHash,
          input.password,
        );
      } else {
        await this.passwords.verifyDummy(input.password);
      }
      if (!valid) {
        await this.auth.recordSignInFailure(inv.email, existing.id, meta.ip);
        throw problem(
          'INVALID_CREDENTIALS',
          401,
          'Email or password is incorrect',
        );
      }
      if (existing.status !== 'ACTIVE') {
        throw problem('FORBIDDEN', 403, 'This account is not active');
      }
      if (
        existing.roles.some(
          (r) => r.operatorId && r.operatorId !== inv.operatorId,
        )
      ) {
        throw problem(
          'CONFLICT',
          409,
          'This account already belongs to another operator',
        );
      }
    } else {
      const rules = passwordSchema.safeParse(input.password);
      if (!rules.success) {
        throw problem(
          'VALIDATION_FAILED',
          422,
          'Validation failed',
          undefined,
          [
            {
              field: 'password',
              code: 'invalid_password',
              message:
                rules.error.issues[0]?.message ?? 'Choose another password.',
            },
          ],
        );
      }
      passwordHash = await this.passwords.hash(input.password);
    }
    const userId = existing?.id ?? uuidv7();
    try {
      await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.invitation.updateMany({
          where: {
            tokenHash: hash,
            acceptedAt: null,
            revokedAt: null,
            expiresAt: { gt: new Date() },
          },
          data: { acceptedAt: new Date() },
        });
        if (claimed.count !== 1) throw notFound();
        if (!existing) {
          await tx.user.create({
            data: {
              id: userId,
              email: inv.email,
              passwordHash: passwordHash ?? null,
              fullName: input.fullName,
              emailVerifiedAt: new Date(),
            },
          });
        }
        await tx.roleAssignment.upsert({
          where: { userId_role: { userId, role: inv.role } },
          create: { userId, role: inv.role, operatorId: inv.operatorId },
          update: {},
        });
        if (inv.role === 'OPERATOR_STAFF') {
          await tx.staffLocation.createMany({
            data: inv.locationIds.map((locationId) => ({ userId, locationId })),
            skipDuplicates: true,
          });
        }
        await this.audit.record(
          {
            action: 'invitation.accepted',
            userId,
            resource: { type: 'invitation', id: inv.id },
            ipPrefix: ipPrefix(meta.ip),
            changes: { operatorId: inv.operatorId, role: inv.role },
          },
          tx,
        );
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw problem(
          'EMAIL_TAKEN',
          409,
          'An account with this email already exists',
        );
      }
      throw error;
    }
    if (existing) await this.throttle.reset(inv.email, meta.ip);
  }

  /** Staff of the operator with their locations, and invitations still waiting. */
  async listStaff(operatorId: string) {
    const now = new Date();
    const [users, pending] = await Promise.all([
      this.prisma.user.findMany({
        where: { roles: { some: { role: 'OPERATOR_STAFF', operatorId } } },
        include: { staffLocations: true },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.invitation.findMany({
        where: {
          operatorId,
          role: 'OPERATOR_STAFF',
          acceptedAt: null,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    return {
      items: users.map((u) => ({
        userId: u.id,
        email: u.email,
        fullName: u.fullName,
        active: true,
        locationIds: u.staffLocations.map((l) => l.locationId),
      })),
      pendingInvitations: pending.map((i) => ({
        id: i.id,
        email: i.email,
        fullName: i.fullName,
        locationIds: i.locationIds,
        expiresAt: i.expiresAt.toISOString(),
      })),
    };
  }

  /**
   * Changes a staff member's locations or deactivates them. Another operator's user is a 404.
   * Deactivating removes the staff role and locations and ends the user's fleet sessions at once.
   */
  async updateStaff(
    actorId: string,
    operatorId: string,
    userId: string,
    input: UpdateStaffInput,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const member = await tx.roleAssignment.findFirst({
        where: { userId, role: 'OPERATOR_STAFF', operatorId },
        include: { user: true },
      });
      if (!member) throw problem('NOT_FOUND', 404, 'Staff member not found');
      const { user } = member;
      const resource = { type: 'user', id: userId };
      if (input.active === false) {
        await tx.roleAssignment.delete({
          where: { userId_role: { userId, role: 'OPERATOR_STAFF' } },
        });
        await tx.staffLocation.deleteMany({ where: { userId } });
        await this.sessions.revoke(
          { userId, audience: audienceOf('fleet') },
          'STAFF_DEACTIVATED',
          tx,
        );
        await this.audit.record(
          {
            action: 'staff.deactivated',
            userId: actorId,
            resource,
            changes: { operatorId },
          },
          tx,
        );
        return {
          userId,
          email: user.email,
          fullName: user.fullName,
          active: false,
          locationIds: [] as string[],
        };
      }
      if (input.locationIds) {
        const locationIds = [...new Set(input.locationIds)];
        await tx.staffLocation.deleteMany({ where: { userId } });
        await tx.staffLocation.createMany({
          data: locationIds.map((locationId) => ({ userId, locationId })),
        });
        // The old token's `loc` must stop working now, not when it expires.
        await this.sessions.revoke(
          { userId, audience: audienceOf('fleet') },
          'STAFF_LOCATIONS_CHANGED',
          tx,
        );
        await this.audit.record(
          {
            action: 'staff.updated',
            userId: actorId,
            resource,
            changes: { operatorId, locationIds },
          },
          tx,
        );
      }
      const rows = await tx.staffLocation.findMany({ where: { userId } });
      return {
        userId,
        email: user.email,
        fullName: user.fullName,
        active: true,
        locationIds: rows.map((l) => l.locationId),
      };
    });
  }

  /** An open invitation, or 404 for an unknown, expired, used or revoked one. */
  private async usable(tokenHash: string) {
    const inv = await this.prisma.invitation.findUnique({
      where: { tokenHash },
    });
    if (
      !inv ||
      inv.acceptedAt ||
      inv.revokedAt ||
      inv.expiresAt <= new Date()
    ) {
      throw notFound();
    }
    return inv;
  }
}
