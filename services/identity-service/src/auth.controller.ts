import {
  Body,
  Controller,
  Delete,
  Headers,
  HttpCode,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { Auth, type AuthClaims, RequirePermission } from '@fleetos/auth';
import {
  ZodValidationPipe,
  getCorrelationId,
  problem,
} from '@fleetos/nest-kit';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { AccessGuard } from './access.guard';
import { AccountService } from './account.service';
import { CONFIG, type Config } from './config';
import { GoogleService } from './google.service';
import { InvitationService } from './invitation.service';
import { type Authenticated, AuthService } from './auth.service';
import { MfaService } from './mfa.service';
import { RetryAfterInterceptor } from './retry-after';
import {
  type AcceptInvitationInput,
  type LoginInput,
  type OperatorInvitationInput,
  type StaffInvitationInput,
  type UpdateStaffInput,
  acceptInvitationSchema,
  type RegisterInput,
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  mfaConfirmSchema,
  mfaSetupSchema,
  mfaVerifySchema,
  operatorInvitationSchema,
  registerSchema,
  resetPasswordSchema,
  sessionScopeSchema,
  staffInvitationSchema,
  updateProfileSchema,
  updateStaffSchema,
  verifyEmailSchema,
} from './schemas';
import { type RequestMeta, SessionService } from './session.service';
import { CLIENTS, TokenService, clientOf } from './token.service';

const REFRESH_PATH = '/v1/auth/refresh';
const cookieName = (client: string): string => `fos_rt_${client}`;
const cookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'strict',
  path: REFRESH_PATH,
} as const;

/** Client address: the gateway puts the real one first in X-Forwarded-For. */
function requestMeta(req: Request): RequestMeta {
  const forwarded = req.header('x-forwarded-for')?.split(',')[0]?.trim();
  return {
    ip:
      forwarded ||
      req.socket.remoteAddress?.replace('::ffff:', '') ||
      '0.0.0.0',
    userAgent: req.header('user-agent') ?? null,
  };
}

function readRefreshCookie(req: Request): string | undefined {
  const cookies = new Map(
    (req.header('cookie') ?? '').split(';').map((pair) => {
      const [name = '', ...value] = pair.trim().split('=');
      return [name, value.join('=')] as const;
    }),
  );
  for (const client of CLIENTS) {
    const value = cookies.get(cookieName(client));
    if (value) return value;
  }
  return undefined;
}

function sendSession(
  res: Response,
  session: Authenticated,
): Authenticated['body'] {
  res.cookie(cookieName(session.cookie.client), session.cookie.value, {
    ...cookieOptions,
    maxAge: session.cookie.maxAgeSeconds * 1000,
  });
  return session.body;
}

@Controller('v1/auth')
@UseInterceptors(RetryAfterInterceptor)
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly google: GoogleService,
    private readonly mfa: MfaService,
    private readonly invitations: InvitationService,
    @Inject(CONFIG) private readonly cfg: Config,
  ) {}

  @Get('providers')
  providers() {
    return { google: this.google.configured };
  }

  @Get('google/start')
  async googleStart(
    @Query('client') client: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    res.redirect(302, await this.google.start(client));
  }

  @Get('google/callback')
  async googleCallback(
    @Query() query: { code?: string; state?: string; error?: string },
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const result = await this.google.callback(
      {
        code: typeof query.code === 'string' ? query.code : undefined,
        state: typeof query.state === 'string' ? query.state : undefined,
        error: typeof query.error === 'string' ? query.error : undefined,
      },
      requestMeta(req),
    );
    const web = this.cfg.WEB_BASE_URL.replace(/\/$/, '');
    if ('error' in result) {
      res.redirect(302, `${web}/sign-in?error=${result.error}`);
      return;
    }
    sendSession(res, result.session);
    res.redirect(302, `${web}/auth/callback`);
  }

  @Get('invitations/:token')
  preview(@Param('token') token: string) {
    // Anything that cannot be a token is as unknown as a wrong one.
    if (token.length < 20 || token.length > 200) {
      throw problem(
        'NOT_FOUND',
        404,
        'This invitation is invalid or has expired',
      );
    }
    return this.invitations.preview(token);
  }

  @Post('invitations/accept')
  @HttpCode(204)
  async acceptInvitation(
    @Body(new ZodValidationPipe(acceptInvitationSchema))
    body: AcceptInvitationInput,
    @Req() req: Request,
  ): Promise<void> {
    await this.invitations.accept(body, requestMeta(req));
  }

  @Post('register')
  register(
    @Body(new ZodValidationPipe(registerSchema)) body: RegisterInput,
    @Req() req: Request,
  ) {
    return this.auth.register(body, requestMeta(req));
  }

  @Post('verify-email')
  @HttpCode(204)
  async verifyEmail(
    @Body(new ZodValidationPipe(verifyEmailSchema)) body: { token: string },
    @Req() req: Request,
  ): Promise<void> {
    await this.auth.verifyEmail(body.token, requestMeta(req));
  }

  @Post('verify-email/resend')
  @HttpCode(202)
  @UseGuards(AccessGuard)
  async resend(@Auth() claims: AuthClaims): Promise<void> {
    await this.auth.resendVerification(claims.userId);
  }

  @Post('login')
  @HttpCode(200)
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const result = await this.auth.login(body, requestMeta(req));
    if ('mfaToken' in result) {
      // An admin has proven the password but has no session yet; the problem carries the token for the next step.
      res
        .status(401)
        .type('application/problem+json')
        .json({
          type: `https://docs.fleetos.dev/errors/${result.code.toLowerCase().replaceAll('_', '-')}`,
          title:
            result.code === 'MFA_REQUIRED'
              ? 'Verification code required'
              : 'Set up your authenticator app',
          status: 401,
          code: result.code,
          correlationId: getCorrelationId() ?? '',
          errors: [],
          mfaToken: result.mfaToken,
        });
      return;
    }
    res.json(sendSession(res, result));
  }

  @Post('mfa/setup')
  @HttpCode(200)
  setup(
    @Body(new ZodValidationPipe(mfaSetupSchema)) body: { mfaToken: string },
  ) {
    return this.mfa.setup(body.mfaToken);
  }

  @Post('mfa/confirm')
  @HttpCode(200)
  confirm(
    @Body(new ZodValidationPipe(mfaConfirmSchema))
    body: { mfaToken: string; code: string },
    @Req() req: Request,
  ) {
    return this.mfa.confirm(body.mfaToken, body.code, requestMeta(req));
  }

  @Post('mfa/verify')
  @HttpCode(200)
  async verify(
    @Body(new ZodValidationPipe(mfaVerifySchema))
    body: { mfaToken: string; code?: string; recoveryCode?: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return sendSession(
      res,
      await this.mfa.verify(body.mfaToken, body, requestMeta(req)),
    );
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return sendSession(res, await this.auth.refresh(readRefreshCookie(req)));
  }

  @Post('logout')
  @HttpCode(204)
  @UseGuards(AccessGuard)
  async logout(
    @Auth() claims: AuthClaims,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.logout(claims.sid);
    res.clearCookie(cookieName(clientOf(claims.audience)), cookieOptions);
  }

  @Post('password/forgot')
  @HttpCode(202)
  async forgot(
    @Body(new ZodValidationPipe(forgotPasswordSchema)) body: { email: string },
  ): Promise<void> {
    await this.auth.forgotPassword(body.email);
  }

  @Post('password/reset')
  @HttpCode(204)
  async reset(
    @Body(new ZodValidationPipe(resetPasswordSchema))
    body: { token: string; newPassword: string },
    @Req() req: Request,
  ): Promise<void> {
    await this.auth.resetPassword(
      body.token,
      body.newPassword,
      requestMeta(req),
    );
  }
}

@Controller('v1/me')
@RequirePermission('account:manage')
// Decorators apply bottom-up, so AccessGuard sets `req.auth` before the permission check runs.
@UseGuards(AccessGuard)
@UseInterceptors(RetryAfterInterceptor)
export class MeController {
  constructor(
    private readonly account: AccountService,
    private readonly sessions: SessionService,
  ) {}

  @Get()
  async get(
    @Auth() claims: AuthClaims,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { profile, version } = await this.account.get(claims.userId);
    res.setHeader('ETag', `"v${version}"`);
    return profile;
  }

  @Patch()
  async update(
    @Auth() claims: AuthClaims,
    @Body(new ZodValidationPipe(updateProfileSchema))
    body: { fullName?: string | undefined; phone?: string | null | undefined },
    @Headers('if-match') ifMatch: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { profile, version } = await this.account.update(
      claims.userId,
      body,
      ifMatch,
    );
    res.setHeader('ETag', `"v${version}"`);
    return profile;
  }

  @Post('password')
  @HttpCode(204)
  async changePassword(
    @Auth() claims: AuthClaims,
    @Body(new ZodValidationPipe(changePasswordSchema))
    body: { currentPassword: string; newPassword: string },
    @Req() req: Request,
  ): Promise<void> {
    await this.account.changePassword(
      claims,
      body.currentPassword,
      body.newPassword,
      requestMeta(req),
    );
  }

  @Get('sessions')
  listSessions(@Auth() claims: AuthClaims) {
    return this.sessions.listActive(claims.userId, claims.sid);
  }

  @Delete('sessions')
  @HttpCode(204)
  async revokeOthers(
    @Auth() claims: AuthClaims,
    @Query('scope', new ZodValidationPipe(sessionScopeSchema)) scope: 'others',
  ): Promise<void> {
    await this.sessions.revokeOthers(claims.userId, claims.sid, scope);
  }

  @Delete('sessions/:id')
  @HttpCode(204)
  async revokeSession(
    @Auth() claims: AuthClaims,
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    // Anything that is not one of the caller's own sessions, even a malformed id, is a 404.
    if (!z.uuid().safeParse(id).success) {
      throw problem('NOT_FOUND', 404, 'Session not found');
    }
    const client = await this.sessions.revokeOwn(claims.userId, id);
    if (id === claims.sid) res.clearCookie(cookieName(client), cookieOptions);
  }
}

@Controller('v1/admin/operators')
@RequirePermission('operators:manage')
@UseGuards(AccessGuard)
export class AdminInvitationController {
  constructor(private readonly invitations: InvitationService) {}

  @Post(':operatorId/invitations')
  invite(
    @Auth() claims: AuthClaims,
    @Param('operatorId', new ZodValidationPipe(z.uuid())) operatorId: string,
    @Body(new ZodValidationPipe(operatorInvitationSchema))
    body: OperatorInvitationInput,
  ) {
    return this.invitations.invite(
      claims.userId,
      operatorId,
      'OPERATOR_ADMIN',
      body,
    );
  }
}

/** The operator always comes from the caller's token, never from the request. */
function operatorOf(claims: AuthClaims): string {
  if (!claims.operatorId) throw problem('FORBIDDEN', 403, 'Not allowed');
  return claims.operatorId;
}

@Controller('v1/fleet/staff')
@RequirePermission('operator:staff')
@UseGuards(AccessGuard)
export class StaffController {
  constructor(private readonly invitations: InvitationService) {}

  @Post('invitations')
  invite(
    @Auth() claims: AuthClaims,
    @Body(new ZodValidationPipe(staffInvitationSchema))
    body: StaffInvitationInput,
  ) {
    return this.invitations.invite(
      claims.userId,
      operatorOf(claims),
      'OPERATOR_STAFF',
      body,
    );
  }

  @Get()
  list(@Auth() claims: AuthClaims) {
    return this.invitations.listStaff(operatorOf(claims));
  }

  @Patch(':userId')
  update(
    @Auth() claims: AuthClaims,
    @Param('userId') userId: string,
    @Body(new ZodValidationPipe(updateStaffSchema)) body: UpdateStaffInput,
  ) {
    // Anything that is not a staff member of the caller's operator, even a malformed id, is a 404.
    if (!z.uuid().safeParse(userId).success) {
      throw problem('NOT_FOUND', 404, 'Staff member not found');
    }
    return this.invitations.updateStaff(
      claims.userId,
      operatorOf(claims),
      userId,
      body,
    );
  }
}

/** Never routed by the gateway: called by the notification service inside the network. */
@Controller('internal/v1/users')
export class InternalController {
  constructor(private readonly account: AccountService) {}

  @Get(':id/contact')
  contact(@Param('id', new ZodValidationPipe(z.uuid())) id: string) {
    return this.account.contact(id);
  }
}

@Controller('.well-known')
export class JwksController {
  constructor(private readonly tokens: TokenService) {}

  @Get('jwks.json')
  jwks(@Res({ passthrough: true }) res: Response) {
    res.setHeader('Cache-Control', 'public, max-age=300');
    return this.tokens.jwks;
  }
}
