import { Injectable } from '@nestjs/common';
import { logger, problem } from '@fleetos/nest-kit';
import { v7 as uuidv7 } from 'uuid';
import { AuditService } from './audit.service';
import { EmailService } from './email.service';
import { Prisma } from '../generated/prisma';
import { PrismaService, RedisService } from './infra';
import { issueMfaToken } from './mfa-token';
import { PasswordService } from './password.service';
import { RetryAfterError } from './retry-after';
import type { LoginInput, LoginResponse, RegisterInput } from './schemas';
import {
  type RequestMeta,
  SessionService,
  cookieMaxAgeSeconds,
  idleExpiry,
  ipPrefix,
} from './session.service';
import { BLOCK_SECONDS, ThrottleService } from './throttle.service';
import {
  ACCESS_TOKEN_SECONDS,
  type Client,
  TokenService,
  audienceOf,
  clientOf,
  hashToken,
  newOpaqueToken,
} from './token.service';

const MINUTE = 60_000;
const VERIFY_TTL_MS = 24 * 60 * MINUTE; // RULE-37
const RESET_TTL_MS = 30 * MINUTE; // RULE-38
const REFRESH_GRACE_MS = 10_000;
const RESEND_LIMIT = 3;
const RESEND_WINDOW_SECONDS = 3600;

/** Which roles may open which client. `null` means any role except PLATFORM_ADMIN (admins stay out of the customer app). */
const CLIENT_ROLES: Record<Client, string[] | null> = {
  web: null,
  fleet: ['OPERATOR_ADMIN', 'OPERATOR_STAFF'],
  admin: ['PLATFORM_ADMIN'],
};

/** The 403 for a user whose roles do not fit the client; used by sign-in, Google sign-in and refresh. */
export function assertClientAllowed(user: UserWithRoles, client: Client): void {
  const allowed = CLIENT_ROLES[client];
  const roles = user.roles.map((r) => r.role);
  const refused = allowed
    ? !roles.some((r) => allowed.includes(r))
    : roles.includes('PLATFORM_ADMIN');
  if (refused) {
    throw problem('FORBIDDEN', 403, 'This account cannot use this app');
  }
}

export interface Authenticated {
  body: LoginResponse;
  cookie: { client: Client; value: string; maxAgeSeconds: number };
}

const unauthenticated = () => problem('UNAUTHENTICATED', 401, 'Sign in again');
const tokenInvalid = () =>
  problem(
    'TOKEN_INVALID',
    400,
    'This link is invalid or has expired',
    'Ask for a new link and try again.',
  );

/** What a session needs to know about a user: roles, and admin groups for the token claims. */
export const USER_INCLUDE = {
  roles: true,
  adminGroups: true,
  staffLocations: true,
} as const;
export type UserWithRoles = Prisma.UserGetPayload<{
  include: typeof USER_INCLUDE;
}>;

/** Login for an admin stops here: no session until the second factor is proven. */
export interface MfaChallenge {
  code: 'MFA_REQUIRED' | 'MFA_SETUP_REQUIRED';
  mfaToken: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly sessions: SessionService,
    private readonly throttle: ThrottleService,
    private readonly email: EmailService,
    private readonly audit: AuditService,
  ) {}

  async register(input: RegisterInput, meta: RequestMeta) {
    const taken = problem(
      'EMAIL_TAKEN',
      409,
      'An account with this email already exists',
    );
    if (await this.prisma.user.findUnique({ where: { email: input.email } })) {
      throw taken;
    }
    const passwordHash = await this.passwords.hash(input.password);
    const id = uuidv7();
    const verification = newOpaqueToken();
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.user.create({
          data: {
            id,
            email: input.email,
            passwordHash,
            fullName: input.fullName,
            roles: { create: { role: 'CUSTOMER' } },
          },
        });
        await tx.oneTimeToken.create({
          data: {
            tokenHash: verification.hash,
            userId: id,
            purpose: 'VERIFY_EMAIL',
            expiresAt: new Date(Date.now() + VERIFY_TTL_MS),
          },
        });
        await this.audit.record(
          {
            action: 'user.registered',
            userId: id,
            ipPrefix: ipPrefix(meta.ip),
          },
          tx,
        );
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw taken;
      }
      throw error;
    }
    this.email.send('verify-email', id, {
      link: this.email.linkTo('/verify-email', verification.token),
    });
    return {
      id,
      email: input.email,
      fullName: input.fullName,
      emailVerified: false as const,
    };
  }

  async verifyEmail(token: string, meta: RequestMeta): Promise<void> {
    const used = await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const hash = hashToken(token);
      const row = await tx.oneTimeToken.findUnique({
        where: { tokenHash: hash },
      });
      if (row?.purpose !== 'VERIFY_EMAIL') return null;
      const claimed = await tx.oneTimeToken.updateMany({
        where: { tokenHash: hash, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (claimed.count !== 1) return null;
      await tx.user.updateMany({
        where: { id: row.userId, emailVerifiedAt: null },
        data: { emailVerifiedAt: now },
      });
      await this.audit.record(
        {
          action: 'user.email_verified',
          userId: row.userId,
          ipPrefix: ipPrefix(meta.ip),
        },
        tx,
      );
      return row.userId;
    });
    if (!used) throw tokenInvalid();
  }

  async resendVerification(userId: string): Promise<void> {
    const count = await this.throttle.hit(
      `verify-resend:${userId}`,
      RESEND_WINDOW_SECONDS,
    );
    if (count > RESEND_LIMIT) {
      throw new RetryAfterError(
        await this.throttle.ttl(`verify-resend:${userId}`),
        problem(
          'RATE_LIMITED',
          429,
          'Too many verification emails',
          'You can ask for 3 per hour.',
        ),
      );
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.emailVerifiedAt) return;
    const verification = await this.issueOneTimeToken(
      userId,
      'VERIFY_EMAIL',
      VERIFY_TTL_MS,
    );
    this.email.send('verify-email', userId, {
      link: this.email.linkTo('/verify-email', verification),
    });
  }

  async login(
    input: LoginInput,
    meta: RequestMeta,
  ): Promise<Authenticated | MfaChallenge> {
    await this.throttle.assertAllowed(input.email, meta.ip);
    const user = await this.prisma.user.findUnique({
      where: { email: input.email },
      include: USER_INCLUDE,
    });
    let valid = false;
    if (user?.passwordHash) {
      valid = await this.passwords.verify(user.passwordHash, input.password);
    } else {
      // Same work as a real check, so an unknown email (or an account without a password) is not faster to reject.
      await this.passwords.verifyDummy(input.password);
    }
    if (!user || !valid) {
      await this.recordSignInFailure(input.email, user?.id ?? null, meta.ip);
      throw problem(
        'INVALID_CREDENTIALS',
        401,
        'Email or password is incorrect',
      );
    }
    if (user.status !== 'ACTIVE') {
      throw problem('FORBIDDEN', 403, 'This account is not active');
    }
    assertClientAllowed(user, input.client);
    if (user.passwordHash && this.passwords.needsRehash(user.passwordHash)) {
      await this.upgradeHash(user.id, input.password);
    }
    if (input.client === 'admin') {
      // The failure count stays until the second factor passes, so a known password cannot reset it.
      const enrolled = await this.prisma.mfaCredential.count({
        where: { userId: user.id, confirmedAt: { not: null } },
      });
      return {
        code: enrolled > 0 ? 'MFA_REQUIRED' : 'MFA_SETUP_REQUIRED',
        mfaToken: await issueMfaToken(
          this.redis,
          user.id,
          enrolled > 0 ? 'verify' : 'setup',
        ),
      };
    }
    await this.throttle.reset(input.email, meta.ip);
    return this.startSession(user, input.client, meta);
  }

  /** Counts a wrong password or code toward the per-account throttle; the failure that starts a block audits it and emails the user. */
  async recordSignInFailure(
    email: string,
    userId: string | null,
    ip: string,
  ): Promise<void> {
    const blocked = await this.throttle.recordFailure(email, ip);
    if (!blocked || !userId) return;
    await this.audit.record({
      action: 'user.sign_in_blocked',
      userId,
      ipPrefix: ipPrefix(ip),
    });
    this.email.send('sign-in-blocked', userId, {
      unblockAt: new Date(Date.now() + BLOCK_SECONDS * 1000).toISOString(),
    });
  }

  /** Opens a session for an already-authenticated, active user (password or Google sign-in). */
  async startSession(
    user: UserWithRoles,
    client: Client,
    meta: RequestMeta,
  ): Promise<Authenticated> {
    const session = await this.sessions.start(user.id, client, meta);
    return this.authenticated(
      user,
      session.sessionId,
      client,
      session.refreshToken,
    );
  }

  async refresh(cookieToken: string | undefined): Promise<Authenticated> {
    if (!cookieToken) throw unauthenticated();
    const hash = hashToken(cookieToken);
    const row = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hash },
      include: { session: { include: { user: { include: USER_INCLUDE } } } },
    });
    if (!row) throw unauthenticated();
    const { session } = row;
    const { user } = session;
    const now = new Date();
    const client = clientOf(session.audience);
    if (
      session.revokedAt ||
      session.idleExpiresAt <= now ||
      session.absoluteExpiresAt <= now ||
      user.status !== 'ACTIVE'
    ) {
      // An expired fleet or admin session also goes on the Redis list, so the gateway stops its access token now.
      const expired =
        session.idleExpiresAt <= now || session.absoluteExpiresAt <= now;
      if (expired && !session.revokedAt) {
        await this.sessions.revoke({ id: session.id }, 'EXPIRED');
      }
      throw unauthenticated();
    }
    assertClientAllowed(user, client);

    if (row.rotatedAt) {
      // Already rotated. Inside the grace window (parallel tabs) hand back the same new token.
      if (row.graceUntil && now <= row.graceUntil) {
        const same = await this.graceToken(hash);
        if (same) return this.authenticated(user, session.id, client, same);
        throw unauthenticated();
      }
      await this.handleReuse(session.familyId, user.id);
      throw unauthenticated();
    }

    const next = newOpaqueToken();
    const nextId = uuidv7();
    const rotated = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.refreshToken.updateMany({
        where: { id: row.id, rotatedAt: null },
        data: {
          rotatedAt: now,
          graceUntil: new Date(now.getTime() + REFRESH_GRACE_MS),
          replacedBy: nextId,
        },
      });
      if (claimed.count !== 1) return false;
      await tx.refreshToken.create({
        data: { id: nextId, sessionId: session.id, tokenHash: next.hash },
      });
      await tx.session.update({
        where: { id: session.id },
        data: {
          lastUsedAt: now,
          idleExpiresAt: idleExpiry(client, now, session.absoluteExpiresAt),
        },
      });
      return true;
    });
    if (!rotated) {
      // A parallel request rotated it a moment ago: it is now inside the grace window.
      return this.refresh(cookieToken);
    }
    await this.redis.set(
      `refresh-grace:${hash}`,
      next.token,
      'PX',
      REFRESH_GRACE_MS,
    );
    return this.authenticated(user, session.id, client, next.token);
  }

  async logout(sid: string): Promise<void> {
    await this.sessions.revoke({ id: sid }, 'LOGOUT');
  }

  /** Always succeeds from the caller's point of view, whether or not the address has an account. */
  async forgotPassword(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || user.status !== 'ACTIVE') return;
    const token = await this.issueOneTimeToken(
      user.id,
      'RESET_PASSWORD',
      RESET_TTL_MS,
    );
    this.email.send('password-reset', user.id, {
      link: this.email.linkTo('/reset-password', token),
    });
  }

  async resetPassword(
    token: string,
    newPassword: string,
    meta: RequestMeta,
  ): Promise<void> {
    const hash = hashToken(token);
    const row = await this.prisma.oneTimeToken.findUnique({
      where: { tokenHash: hash },
    });
    if (
      row?.purpose !== 'RESET_PASSWORD' ||
      row.usedAt ||
      row.expiresAt <= new Date()
    ) {
      throw tokenInvalid();
    }
    const passwordHash = await this.passwords.hash(newPassword);
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.oneTimeToken.updateMany({
        where: { tokenHash: hash, usedAt: null, expiresAt: { gt: new Date() } },
        data: { usedAt: new Date() },
      });
      if (claimed.count !== 1) throw tokenInvalid();
      await tx.user.update({
        where: { id: row.userId },
        data: { passwordHash, version: { increment: 1 } },
      });
      await this.sessions.revoke({ userId: row.userId }, 'PASSWORD_RESET', tx);
      await this.audit.record(
        {
          action: 'user.password_reset',
          userId: row.userId,
          ipPrefix: ipPrefix(meta.ip),
        },
        tx,
      );
    });
    this.email.send('password-changed', row.userId);
  }

  private async issueOneTimeToken(
    userId: string,
    purpose: 'VERIFY_EMAIL' | 'RESET_PASSWORD',
    ttlMs: number,
  ): Promise<string> {
    const { token, hash } = newOpaqueToken();
    await this.prisma.$transaction([
      // A new link replaces the older ones.
      this.prisma.oneTimeToken.updateMany({
        where: { userId, purpose, usedAt: null },
        data: { usedAt: new Date() },
      }),
      this.prisma.oneTimeToken.create({
        data: {
          tokenHash: hash,
          userId,
          purpose,
          expiresAt: new Date(Date.now() + ttlMs),
        },
      }),
    ]);
    return token;
  }

  private async graceToken(oldHash: string): Promise<string | null> {
    // The request that rotated the token stores the new one a moment after its transaction commits.
    for (let attempt = 0; attempt < 10; attempt++) {
      const token = await this.redis.get(`refresh-grace:${oldHash}`);
      if (token) return token;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return null;
  }

  private async handleReuse(familyId: string, userId: string): Promise<void> {
    await this.sessions.revoke({ familyId }, 'REFRESH_TOKEN_REUSE');
    await this.audit.record({
      action: 'session.refresh_token_reuse_detected',
      userId,
    });
    this.email.send('refresh-token-reuse', userId);
  }

  private async upgradeHash(userId: string, password: string): Promise<void> {
    try {
      await this.prisma.user.update({
        where: { id: userId },
        data: { passwordHash: await this.passwords.hash(password) },
      });
    } catch (error) {
      // The sign-in itself succeeded; the hash is upgraded at the next one.
      logger.warn({ err: error }, 'password hash upgrade failed');
    }
  }

  private async authenticated(
    user: UserWithRoles,
    sid: string,
    client: Client,
    refreshToken: string,
  ): Promise<Authenticated> {
    const roles = user.roles.map((r) => r.role);
    const accessToken = await this.tokens.sign({
      userId: user.id,
      sid,
      roles,
      audience: audienceOf(client),
      groups: user.adminGroups.map((g) => g.adminGroup),
      operatorId: user.roles.find((r) => r.operatorId)?.operatorId,
      // Staff tokens list their locations (an operator admin sees every location of the operator).
      locationIds: roles.includes('OPERATOR_STAFF')
        ? user.staffLocations.map((l) => l.locationId)
        : undefined,
    });
    return {
      body: {
        accessToken,
        tokenType: 'Bearer',
        expiresIn: ACCESS_TOKEN_SECONDS as 900,
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          emailVerified: user.emailVerifiedAt !== null,
          roles,
        },
      },
      cookie: {
        client,
        value: refreshToken,
        maxAgeSeconds: cookieMaxAgeSeconds(client),
      },
    };
  }
}
