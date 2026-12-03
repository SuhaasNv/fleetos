import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { AppError, logger, problem } from '@fleetos/nest-kit';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { v7 as uuidv7 } from 'uuid';
import { AuditService } from './audit.service';
import {
  type Authenticated,
  AuthService,
  assertClientAllowed,
  USER_INCLUDE,
  type UserWithRoles,
} from './auth.service';
import { CONFIG, type Config } from './config';
import { PrismaService, RedisService } from './infra';
import { type RequestMeta, SessionService, ipPrefix } from './session.service';

const STATE_TTL_SECONDS = 600;
const PROVIDER = 'google';
const TOKEN_TIMEOUT_MS = 10_000;
const stateKey = (state: string): string => `google-state:${state}`;
const random = (): string => randomBytes(32).toString('base64url');

interface PendingState {
  verifier: string;
  nonce: string;
  client: string;
  createdAt: number;
}

interface GoogleClaims {
  sub: string;
  email: string;
  name: string;
}

/** Error codes the web app shows as they are; anything else becomes GOOGLE_FAILED. */
const SHOWN_ERRORS = new Set([
  'GOOGLE_EMAIL_UNVERIFIED',
  'ACCOUNT_SUSPENDED',
  'FORBIDDEN',
]);

/** OpenID Connect sign-in with Google (ADR-0021). Google only proves who the person is. */
@Injectable()
export class GoogleService {
  private jwks?: ReturnType<typeof createRemoteJWKSet>;

  constructor(
    @Inject(CONFIG) private readonly cfg: Config,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  get configured(): boolean {
    return Boolean(this.cfg.GOOGLE_CLIENT_ID && this.cfg.GOOGLE_CLIENT_SECRET);
  }

  /** The Google URL to send the browser to. */
  async start(client: string | undefined): Promise<string> {
    if (!this.configured) throw problem('NOT_FOUND', 404, 'Not found');
    if (client !== 'web') {
      throw problem(
        'BAD_REQUEST',
        400,
        'Google sign-in is for the web app only',
      );
    }
    const state = random();
    const nonce = random();
    const verifier = random();
    const pending: PendingState = {
      verifier,
      nonce,
      client,
      createdAt: Date.now(),
    };
    await this.redis.set(
      stateKey(state),
      JSON.stringify(pending),
      'EX',
      STATE_TTL_SECONDS,
    );
    const url = new URL(this.cfg.GOOGLE_AUTH_URL);
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: this.cfg.GOOGLE_CLIENT_ID ?? '',
      redirect_uri: this.cfg.GOOGLE_REDIRECT_URI,
      scope: 'openid email profile',
      state,
      nonce,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
      prompt: 'select_account',
    }).toString();
    return url.toString();
  }

  /** A session to set the cookie from, or the error code for the sign-in page. Never throws. */
  async callback(
    query: { code?: string; state?: string; error?: string },
    meta: RequestMeta,
  ): Promise<{ session: Authenticated } | { error: string }> {
    try {
      if (!this.configured) throw new Error('not configured');
      // Single use: the state is gone after the first look, whatever happens next.
      const raw = query.state
        ? await this.redis.getdel(stateKey(query.state))
        : null;
      if (!raw) throw new Error('unknown or expired state');
      const pending = JSON.parse(raw) as PendingState;
      if (query.error || !query.code) {
        throw new Error('Google returned an error');
      }
      const claims = await this.verifiedClaims(query.code, pending);
      const user = await this.resolveUser(claims, meta);
      return { session: await this.auth.startSession(user, 'web', meta) };
    } catch (error) {
      if (error instanceof AppError && SHOWN_ERRORS.has(error.code)) {
        return { error: error.code };
      }
      // Name, code and reason only: jose errors carry the token claims.
      logger.warn(
        {
          name: error instanceof Error ? error.name : 'unknown',
          code: (error as { code?: unknown }).code,
          reason: error instanceof Error ? error.message : undefined,
        },
        'google sign-in failed',
      );
      return { error: 'GOOGLE_FAILED' };
    }
  }

  private async verifiedClaims(
    code: string,
    pending: PendingState,
  ): Promise<GoogleClaims> {
    const res = await fetch(this.cfg.GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        code_verifier: pending.verifier,
        client_id: this.cfg.GOOGLE_CLIENT_ID ?? '',
        client_secret: this.cfg.GOOGLE_CLIENT_SECRET ?? '',
        redirect_uri: this.cfg.GOOGLE_REDIRECT_URI,
      }),
      signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`token endpoint answered ${res.status}`);
    const idToken = ((await res.json()) as { id_token?: unknown }).id_token;
    if (typeof idToken !== 'string') throw new Error('no id_token');

    this.jwks ??= createRemoteJWKSet(new URL(this.cfg.GOOGLE_JWKS_URL));
    const { payload } = await jwtVerify(idToken, this.jwks, {
      issuer: [this.cfg.GOOGLE_ISSUER, 'accounts.google.com'],
      audience: this.cfg.GOOGLE_CLIENT_ID ?? '',
      algorithms: ['RS256', 'ES256'],
    });
    if (payload['nonce'] !== pending.nonce) throw new Error('nonce mismatch');
    const { sub, email, name } = payload;
    if (typeof sub !== 'string' || typeof email !== 'string') {
      throw new Error('id_token lacks sub or email');
    }
    const verified = payload['email_verified'];
    if (verified !== true && verified !== 'true') {
      throw problem(
        'GOOGLE_EMAIL_UNVERIFIED',
        400,
        'Google email not verified',
      );
    }
    return {
      sub,
      email: email.toLowerCase(),
      name:
        (typeof name === 'string' && name.trim()) ||
        email.split('@')[0] ||
        email,
    };
  }

  /** ADR-0021 matching order: known Google account, then same email, then a new customer. */
  private async resolveUser(
    claims: GoogleClaims,
    meta: RequestMeta,
  ): Promise<UserWithRoles> {
    const at = ipPrefix(meta.ip);
    const linked = await this.prisma.userIdentity.findUnique({
      where: { provider_subject: { provider: PROVIDER, subject: claims.sub } },
      include: { user: { include: USER_INCLUDE } },
    });
    const existing =
      linked?.user ??
      (await this.prisma.user.findUnique({
        where: { email: claims.email },
        include: USER_INCLUDE,
      }));
    if (existing && existing.status !== 'ACTIVE') {
      throw problem('ACCOUNT_SUSPENDED', 403, 'This account is not active');
    }
    if (existing) assertClientAllowed(existing, 'web');

    if (linked && existing) {
      await this.audit.record({
        action: 'user.google_sign_in',
        userId: existing.id,
        ipPrefix: at,
      });
      return existing;
    }

    if (existing) {
      // Unverified email: someone may have registered this address without owning it.
      const takeover = existing.emailVerifiedAt === null;
      await this.prisma.$transaction(async (tx) => {
        await tx.userIdentity.create({
          data: {
            id: uuidv7(),
            provider: PROVIDER,
            subject: claims.sub,
            userId: existing.id,
            emailAtLink: claims.email,
          },
        });
        if (takeover) {
          await tx.user.update({
            where: { id: existing.id },
            data: {
              emailVerifiedAt: new Date(),
              passwordHash: null,
              version: { increment: 1 },
            },
          });
          await this.sessions.revoke(
            { userId: existing.id },
            'GOOGLE_LINKED',
            tx,
          );
        }
        await this.audit.record(
          {
            action: 'user.google_linked',
            userId: existing.id,
            ipPrefix: at,
            changes: { passwordRemoved: takeover },
          },
          tx,
        );
      });
      return this.reload(existing.id);
    }

    const id = uuidv7();
    await this.prisma.$transaction(async (tx) => {
      await tx.user.create({
        data: {
          id,
          email: claims.email,
          emailVerifiedAt: new Date(),
          fullName: claims.name.slice(0, 100),
          roles: { create: { role: 'CUSTOMER' } },
          identities: {
            create: {
              id: uuidv7(),
              provider: PROVIDER,
              subject: claims.sub,
              emailAtLink: claims.email,
            },
          },
        },
      });
      await this.audit.record(
        { action: 'user.created_via_google', userId: id, ipPrefix: at },
        tx,
      );
    });
    return this.reload(id);
  }

  private reload(id: string): Promise<UserWithRoles> {
    return this.prisma.user.findUniqueOrThrow({
      where: { id },
      include: USER_INCLUDE,
    });
  }
}
