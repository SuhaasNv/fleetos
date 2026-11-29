import { Injectable } from '@nestjs/common';
import { problem } from '@fleetos/nest-kit';
import { AuditService } from './audit.service';
import { AuthService } from './auth.service';
import { EmailService } from './email.service';
import { PrismaService } from './infra';
import { PasswordService } from './password.service';
import type { Profile } from './schemas';
import { type RequestMeta, SessionService, ipPrefix } from './session.service';
import { ThrottleService } from './throttle.service';
import type { AuthClaims } from './token.service';

type Row = {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  emailVerifiedAt: Date | null;
  version: number;
  roles: { role: string }[];
};

const toProfile = (u: Row): { profile: Profile; version: number } => ({
  profile: {
    id: u.id,
    email: u.email,
    fullName: u.fullName,
    phone: u.phone,
    emailVerified: u.emailVerifiedAt !== null,
    roles: u.roles.map((r) => r.role),
  },
  version: u.version,
});

@Injectable()
export class AccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly email: EmailService,
    private readonly audit: AuditService,
    private readonly auth: AuthService,
    private readonly throttle: ThrottleService,
  ) {}

  async get(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { roles: true },
    });
    if (!user) throw problem('UNAUTHENTICATED', 401, 'Sign in again');
    return toProfile(user);
  }

  async update(
    userId: string,
    changes: {
      fullName?: string | undefined;
      phone?: string | null | undefined;
    },
    ifMatch: string | undefined,
  ) {
    const current = await this.get(userId);
    if (ifMatch !== undefined && ifMatch !== `"v${current.version}"`) {
      throw problem(
        'PRECONDITION_FAILED',
        412,
        'Your profile changed elsewhere',
        'Reload and try again.',
      );
    }
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(changes.fullName !== undefined && { fullName: changes.fullName }),
        ...(changes.phone !== undefined && { phone: changes.phone }),
        version: { increment: 1 },
      },
      include: { roles: true },
    });
    return toProfile(user);
  }

  async changePassword(
    auth: AuthClaims,
    currentPassword: string,
    newPassword: string,
    meta: RequestMeta,
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: auth.userId },
    });
    if (!user) throw problem('UNAUTHENTICATED', 401, 'Sign in again');
    // Guessing the current password counts like a failed sign-in, and a blocked account is refused outright.
    await this.throttle.assertAllowed(user.email, meta.ip);
    const wrong = (code: string, message: string) =>
      problem('VALIDATION_FAILED', 422, 'Validation failed', undefined, [
        { field: 'currentPassword', code, message },
      ]);
    if (!user.passwordHash) {
      throw wrong(
        'NO_PASSWORD',
        'This account has no password yet; use Forgot password.',
      );
    }
    if (!(await this.passwords.verify(user.passwordHash, currentPassword))) {
      await this.auth.recordSignInFailure(user.email, user.id, meta.ip);
      throw wrong(
        'INVALID_CURRENT_PASSWORD',
        'The current password is not correct.',
      );
    }
    await this.throttle.reset(user.email, meta.ip);
    const passwordHash = await this.passwords.hash(newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash, version: { increment: 1 } },
      });
      await this.sessions.revoke(
        { userId: user.id, id: { not: auth.sid } },
        'PASSWORD_CHANGED',
        tx,
      );
      await this.audit.record(
        {
          action: 'user.password_changed',
          userId: user.id,
          ipPrefix: ipPrefix(meta.ip),
        },
        tx,
      );
    });
    this.email.send('password-changed', user.id);
  }

  async contact(userId: string): Promise<{ email: string; fullName: string }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw problem('NOT_FOUND', 404, 'User not found');
    return { email: user.email, fullName: user.fullName };
  }
}
