import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { type AppError, logger, problem } from '@fleetos/nest-kit';
import { v7 as uuidv7 } from 'uuid';
import { AuditService } from './audit.service';
import {
  type Authenticated,
  AuthService,
  USER_INCLUDE,
  type UserWithRoles,
} from './auth.service';
import { CONFIG, type Config } from './config';
import { PrismaService, RedisService } from './infra';
import { type MfaTokenKind, consumeMfaToken, peekMfaToken } from './mfa-token';
import { type RequestMeta, ipPrefix } from './session.service';
import { ThrottleService } from './throttle.service';
import {
  base32,
  decrypt,
  encrypt,
  matchStep,
  newTotpSecret,
  otpauthUri,
} from './totp';

const RECOVERY_CODE_COUNT = 10;

const invalidToken = () =>
  problem('MFA_TOKEN_INVALID', 401, 'Sign in again', 'Your sign-in expired.');
const wrongCode = () =>
  problem('INVALID_MFA_CODE', 401, 'That code is not correct');

const normalise = (recoveryCode: string): string =>
  recoveryCode.replace(/[\s-]/g, '').toUpperCase();
const hashRecovery = (recoveryCode: string): string =>
  createHash('sha256').update(normalise(recoveryCode)).digest('hex');

/** Ten codes like `K7QXM-2DPWA` (50 bits each). */
const newRecoveryCode = (): string => {
  const text = base32(randomBytes(7)).slice(0, 10);
  return `${text.slice(0, 5)}-${text.slice(5)}`;
};

/** Mandatory TOTP for platform admins (FR-IAM-017). */
@Injectable()
export class MfaService {
  private readonly key: Buffer;

  constructor(
    @Inject(CONFIG) cfg: Config,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly auth: AuthService,
    private readonly throttle: ThrottleService,
    private readonly audit: AuditService,
  ) {
    if (cfg.MFA_ENCRYPTION_KEY) {
      this.key = Buffer.from(cfg.MFA_ENCRYPTION_KEY, 'base64');
    } else {
      logger.warn(
        'MFA_ENCRYPTION_KEY is not set: generated a temporary key. MFA setups stop working on restart. Development only.',
      );
      this.key = randomBytes(32);
    }
  }

  /** Starts (or restarts) enrolment: a new secret that only becomes the real one at `confirm`. */
  async setup(mfaToken: string) {
    const user = await this.userFor(mfaToken, 'setup');
    const secret = newTotpSecret();
    await this.prisma.$transaction([
      this.prisma.mfaCredential.deleteMany({
        where: { userId: user.id, confirmedAt: null },
      }),
      this.prisma.mfaCredential.create({
        data: {
          id: uuidv7(),
          userId: user.id,
          secretEncrypted: encrypt(this.key, secret),
        },
      }),
    ]);
    return {
      otpauthUri: otpauthUri(secret, user.email),
      secret: base32(secret),
    };
  }

  /** Proves the authenticator works, then returns the recovery codes. They are never shown again. */
  async confirm(mfaToken: string, code: string, meta: RequestMeta) {
    const user = await this.userFor(mfaToken, 'setup');
    await this.throttle.assertAllowed(user.email, meta.ip);
    const credential = await this.prisma.mfaCredential.findFirst({
      where: { userId: user.id, confirmedAt: null },
    });
    if (!credential) {
      throw problem(
        'MFA_SETUP_NOT_STARTED',
        409,
        'Start the authenticator setup first',
      );
    }
    const step = matchStep(
      decrypt(this.key, Buffer.from(credential.secretEncrypted)),
      code,
      Date.now(),
      null,
    );
    if (step === null) throw await this.failure(user, meta);

    const recoveryCodes = Array.from(
      { length: RECOVERY_CODE_COUNT },
      newRecoveryCode,
    );
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.mfaCredential.updateMany({
        where: { id: credential.id, confirmedAt: null },
        data: { confirmedAt: new Date(), lastUsedStep: step },
      });
      if (claimed.count !== 1) throw invalidToken();
      await tx.recoveryCode.deleteMany({ where: { userId: user.id } });
      await tx.recoveryCode.createMany({
        data: recoveryCodes.map((c) => ({
          id: uuidv7(),
          userId: user.id,
          codeHash: hashRecovery(c),
        })),
      });
      await this.audit.record(
        {
          action: 'user.mfa_enrolled',
          userId: user.id,
          ipPrefix: ipPrefix(meta.ip),
        },
        tx,
      );
    });
    if (!(await consumeMfaToken(this.redis, mfaToken))) throw invalidToken();
    return { recoveryCodes };
  }

  /** The second step of an admin sign-in: a valid code or recovery code opens the session. */
  async verify(
    mfaToken: string,
    proof: { code?: string | undefined; recoveryCode?: string | undefined },
    meta: RequestMeta,
  ): Promise<Authenticated> {
    const user = await this.userFor(mfaToken, 'verify');
    await this.throttle.assertAllowed(user.email, meta.ip);
    const usedRecovery = proof.code === undefined;
    const accepted = usedRecovery
      ? await this.acceptRecoveryCode(user.id, proof.recoveryCode ?? '')
      : await this.acceptCode(user.id, proof.code ?? '');
    if (!accepted) throw await this.failure(user, meta);
    if (!(await consumeMfaToken(this.redis, mfaToken))) throw invalidToken();

    await this.throttle.reset(user.email, meta.ip);
    await this.audit.record({
      action: usedRecovery ? 'user.recovery_code_used' : 'user.mfa_verified',
      userId: user.id,
      ipPrefix: ipPrefix(meta.ip),
    });
    return this.auth.startSession(user, 'admin', meta);
  }

  private async acceptCode(userId: string, code: string): Promise<boolean> {
    const credential = await this.prisma.mfaCredential.findFirst({
      where: { userId, confirmedAt: { not: null } },
    });
    if (!credential) return false;
    const step = matchStep(
      decrypt(this.key, Buffer.from(credential.secretEncrypted)),
      code,
      Date.now(),
      credential.lastUsedStep,
    );
    if (step === null) return false;
    // The condition makes a second request with the same code lose the race.
    const claimed = await this.prisma.mfaCredential.updateMany({
      where: {
        id: credential.id,
        OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: step } }],
      },
      data: { lastUsedStep: step },
    });
    return claimed.count === 1;
  }

  private async acceptRecoveryCode(
    userId: string,
    recoveryCode: string,
  ): Promise<boolean> {
    const claimed = await this.prisma.recoveryCode.updateMany({
      where: { userId, codeHash: hashRecovery(recoveryCode), usedAt: null },
      data: { usedAt: new Date() },
    });
    return claimed.count === 1;
  }

  /** The admin this token was issued for. Throws 401 for an unknown, expired or wrong-kind token. */
  private async userFor(
    mfaToken: string,
    kind: MfaTokenKind,
  ): Promise<UserWithRoles> {
    const pending = await peekMfaToken(this.redis, mfaToken);
    if (pending?.kind !== kind) throw invalidToken();
    const user = await this.prisma.user.findUnique({
      where: { id: pending.userId },
      include: USER_INCLUDE,
    });
    if (
      !user ||
      user.status !== 'ACTIVE' ||
      !user.roles.some((r) => r.role === 'PLATFORM_ADMIN')
    ) {
      throw invalidToken();
    }
    return user;
  }

  /** Counts the wrong code toward the sign-in throttle and returns the error to throw. */
  private async failure(
    user: UserWithRoles,
    meta: RequestMeta,
  ): Promise<AppError> {
    await this.auth.recordSignInFailure(user.email, user.id, meta.ip);
    await this.audit.record({
      action: 'user.mfa_failed',
      userId: user.id,
      ipPrefix: ipPrefix(meta.ip),
    });
    return wrongCode();
  }
}
