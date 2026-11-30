import {
  OpenAPIRegistry,
  OpenApiGeneratorV31,
  extendZodWithOpenApi,
} from '@asteasolutions/zod-to-openapi';
import { format } from 'prettier';
import { stringify } from 'yaml';
import { z } from 'zod';
import {
  acceptInvitationSchema,
  changePasswordSchema,
  contactSchema,
  forgotPasswordSchema,
  invitationCreatedSchema,
  invitationPreviewSchema,
  loginResponseSchema,
  loginSchema,
  mfaConfirmSchema,
  mfaSetupResponseSchema,
  mfaSetupSchema,
  mfaVerifySchema,
  operatorInvitationSchema,
  profileSchema,
  providersSchema,
  registerSchema,
  registeredUserSchema,
  recoveryCodesSchema,
  resetPasswordSchema,
  sessionScopeSchema,
  sessionsSchema,
  staffInvitationSchema,
  staffListSchema,
  staffMemberResponseSchema,
  updateProfileSchema,
  updateStaffSchema,
  verifyEmailSchema,
} from '../src/schemas';

extendZodWithOpenApi(z);

const problemSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  code: z.string(),
  detail: z.string().optional(),
  correlationId: z.string(),
  errors: z.array(
    z.object({ field: z.string(), code: z.string(), message: z.string() }),
  ),
});

const registry = new OpenAPIRegistry();
const bearer = registry.registerComponent('securitySchemes', 'bearerAuth', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'JWT',
});
const problems = registry.register('Problem', problemSchema);
const problemResponse = (description: string) => ({
  description,
  content: { 'application/problem+json': { schema: problems } },
});
const json = <T extends z.ZodType>(schema: T) => ({
  content: { 'application/json': { schema } },
});
const secured = [{ [bearer.name]: [] }];

const refreshCookie = {
  description:
    'Refresh token cookie fos_rt_web, fos_rt_fleet or fos_rt_admin: HttpOnly, Secure, SameSite=Strict, Path=/v1/auth/refresh.',
  schema: { type: 'string' as const },
};

registry.registerPath({
  method: 'post',
  path: '/v1/auth/register',
  summary: 'Create a customer account and send the verification email',
  request: { body: { required: true, ...json(registerSchema) } },
  responses: {
    201: { description: 'Account created', ...json(registeredUserSchema) },
    409: problemResponse('EMAIL_TAKEN'),
    422: problemResponse('VALIDATION_FAILED (password rules, FR-IAM-010)'),
  },
});
registry.registerPath({
  method: 'post',
  path: '/v1/auth/verify-email',
  summary: 'Use an email verification token (single use, 24 hours)',
  request: { body: { required: true, ...json(verifyEmailSchema) } },
  responses: {
    204: { description: 'Email verified' },
    400: problemResponse('TOKEN_INVALID'),
  },
});
registry.registerPath({
  method: 'post',
  path: '/v1/auth/verify-email/resend',
  summary: 'Send a new verification link (3 per hour per user)',
  security: secured,
  responses: {
    202: { description: 'Accepted' },
    401: problemResponse('UNAUTHENTICATED'),
    429: problemResponse('RATE_LIMITED, with Retry-After'),
  },
});
registry.registerPath({
  method: 'post',
  path: '/v1/auth/login',
  summary: 'Sign in; sets the refresh cookie',
  request: { body: { required: true, ...json(loginSchema) } },
  responses: {
    200: {
      description: 'Signed in',
      headers: { 'Set-Cookie': refreshCookie },
      ...json(loginResponseSchema),
    },
    401: problemResponse(
      'INVALID_CREDENTIALS (same for unknown email and wrong password); for client admin also MFA_REQUIRED or MFA_SETUP_REQUIRED, whose problem body adds mfaToken (single use, 5 minutes) and no session is created',
    ),
    403: problemResponse(
      'FORBIDDEN (suspended, or the roles do not allow this client)',
    ),
    429: problemResponse('SIGN_IN_BLOCKED or RATE_LIMITED, with Retry-After'),
    503: problemResponse('BUSY (too many password hashes in progress)'),
  },
});
const mfaProblems = {
  401: problemResponse(
    'MFA_TOKEN_INVALID (unknown, expired or used mfaToken) or INVALID_MFA_CODE',
  ),
  422: problemResponse('VALIDATION_FAILED'),
  429: problemResponse('SIGN_IN_BLOCKED, with Retry-After'),
};
registry.registerPath({
  method: 'post',
  path: '/v1/auth/mfa/setup',
  summary:
    'Admin MFA: start authenticator setup (needs the mfaToken from MFA_SETUP_REQUIRED)',
  request: { body: { required: true, ...json(mfaSetupSchema) } },
  responses: {
    200: {
      description: 'otpauth URI (for a QR code) and the secret in base32',
      ...json(mfaSetupResponseSchema),
    },
    401: mfaProblems[401],
    422: mfaProblems[422],
  },
});
registry.registerPath({
  method: 'post',
  path: '/v1/auth/mfa/confirm',
  summary:
    'Admin MFA: confirm the first code; returns the 10 recovery codes once, then sign in again',
  request: { body: { required: true, ...json(mfaConfirmSchema) } },
  responses: {
    200: { description: 'Recovery codes', ...json(recoveryCodesSchema) },
    401: mfaProblems[401],
    409: problemResponse('MFA_SETUP_NOT_STARTED'),
    422: mfaProblems[422],
    429: mfaProblems[429],
  },
});
registry.registerPath({
  method: 'post',
  path: '/v1/auth/mfa/verify',
  summary:
    'Admin MFA: finish sign-in with an authenticator code or a recovery code; sets fos_rt_admin',
  request: { body: { required: true, ...json(mfaVerifySchema) } },
  responses: {
    200: {
      description: 'Signed in',
      headers: { 'Set-Cookie': refreshCookie },
      ...json(loginResponseSchema),
    },
    ...mfaProblems,
  },
});
registry.registerPath({
  method: 'post',
  path: '/v1/auth/refresh',
  summary:
    'Rotate the refresh token (cookie only) and issue a new access token',
  responses: {
    200: {
      description: 'New access token and a new cookie',
      headers: { 'Set-Cookie': refreshCookie },
      ...json(loginResponseSchema),
    },
    401: problemResponse(
      'UNAUTHENTICATED (missing, expired, revoked or reused)',
    ),
  },
});
registry.registerPath({
  method: 'post',
  path: '/v1/auth/logout',
  summary: 'Revoke the current session and clear the cookie',
  security: secured,
  responses: {
    204: { description: 'Signed out' },
    401: problemResponse('UNAUTHENTICATED'),
  },
});
registry.registerPath({
  method: 'post',
  path: '/v1/auth/password/forgot',
  summary:
    'Request a reset link; always 202 whether or not the email has an account',
  request: { body: { required: true, ...json(forgotPasswordSchema) } },
  responses: { 202: { description: 'Accepted' } },
});
registry.registerPath({
  method: 'post',
  path: '/v1/auth/password/reset',
  summary:
    'Set a new password with a reset token (single use, 30 minutes); signs out everywhere',
  request: { body: { required: true, ...json(resetPasswordSchema) } },
  responses: {
    204: { description: 'Password changed' },
    400: problemResponse('TOKEN_INVALID'),
    422: problemResponse('VALIDATION_FAILED'),
  },
});
registry.registerPath({
  method: 'get',
  path: '/v1/auth/providers',
  summary: 'Which sign-in providers are configured',
  responses: { 200: { description: 'Providers', ...json(providersSchema) } },
});
registry.registerPath({
  method: 'get',
  path: '/v1/auth/google/start',
  summary: 'Start Google sign-in (ADR-0021): redirects to Google',
  request: { query: z.object({ client: z.literal('web') }) },
  responses: {
    302: {
      description:
        'Redirect to Google (state, nonce and PKCE stored for 10 minutes)',
    },
    400: problemResponse('BAD_REQUEST (client is not web)'),
    404: problemResponse('NOT_FOUND (Google sign-in is not configured)'),
  },
});
registry.registerPath({
  method: 'get',
  path: '/v1/auth/google/callback',
  summary:
    'Google redirects here. Success sets the refresh cookie and redirects to WEB_BASE_URL/auth/callback; failure redirects to WEB_BASE_URL/sign-in?error=GOOGLE_FAILED, GOOGLE_EMAIL_UNVERIFIED or ACCOUNT_SUSPENDED',
  request: {
    query: z.object({
      code: z.string().optional(),
      state: z.string().optional(),
      error: z.string().optional(),
    }),
  },
  responses: {
    302: {
      description: 'Redirect to the web app',
      headers: { 'Set-Cookie': refreshCookie },
    },
  },
});
registry.registerPath({
  method: 'get',
  path: '/v1/me',
  summary: 'The signed-in user',
  security: secured,
  responses: {
    200: {
      description: 'Profile, with ETag "v<version>"',
      ...json(profileSchema),
    },
    401: problemResponse('UNAUTHENTICATED'),
  },
});
registry.registerPath({
  method: 'patch',
  path: '/v1/me',
  summary: 'Change name or phone (optional If-Match)',
  security: secured,
  request: { body: { required: true, ...json(updateProfileSchema) } },
  responses: {
    200: { description: 'Updated profile', ...json(profileSchema) },
    401: problemResponse('UNAUTHENTICATED'),
    412: problemResponse('PRECONDITION_FAILED'),
    422: problemResponse('VALIDATION_FAILED'),
  },
});
registry.registerPath({
  method: 'post',
  path: '/v1/me/password',
  summary:
    'Change password; other sessions are revoked and a security email is sent',
  security: secured,
  request: { body: { required: true, ...json(changePasswordSchema) } },
  responses: {
    204: { description: 'Password changed' },
    401: problemResponse('UNAUTHENTICATED'),
    422: problemResponse(
      'VALIDATION_FAILED (including a wrong current password, which counts toward the sign-in throttle)',
    ),
    429: problemResponse('SIGN_IN_BLOCKED, with Retry-After'),
  },
});
registry.registerPath({
  method: 'get',
  path: '/v1/me/sessions',
  summary: 'Your active sessions, newest first',
  security: secured,
  responses: {
    200: { description: 'Sessions', ...json(sessionsSchema) },
    401: problemResponse('UNAUTHENTICATED'),
  },
});
registry.registerPath({
  method: 'delete',
  path: '/v1/me/sessions/{id}',
  summary:
    'Sign out one of your sessions; ending the current one also clears the cookie',
  security: secured,
  request: { params: z.object({ id: z.uuid() }) },
  responses: {
    204: { description: 'Session ended' },
    401: problemResponse('UNAUTHENTICATED'),
    404: problemResponse('NOT_FOUND (also for another user session)'),
  },
});
registry.registerPath({
  method: 'delete',
  path: '/v1/me/sessions',
  summary: 'Sign out of every session except the current one',
  security: secured,
  request: { query: z.object({ scope: sessionScopeSchema }) },
  responses: {
    204: { description: 'Other sessions ended' },
    401: problemResponse('UNAUTHENTICATED'),
    422: problemResponse('VALIDATION_FAILED (scope must be others)'),
  },
});
const forbidden = problemResponse('FORBIDDEN (the token lacks the permission)');
registry.registerPath({
  method: 'post',
  path: '/v1/admin/operators/{operatorId}/invitations',
  summary:
    'Invite the first operator admin by email (permission operators:manage, admin token). Valid 72 hours (RULE-39); an older open invitation for the same email and operator is revoked. Identity does not call Fleet, so the admin app sends the operator name.',
  security: secured,
  request: {
    params: z.object({ operatorId: z.uuid() }),
    body: { required: true, ...json(operatorInvitationSchema) },
  },
  responses: {
    201: { description: 'Invitation sent', ...json(invitationCreatedSchema) },
    401: problemResponse('UNAUTHENTICATED'),
    403: forbidden,
    422: problemResponse('VALIDATION_FAILED'),
  },
});
registry.registerPath({
  method: 'post',
  path: '/v1/fleet/staff/invitations',
  summary:
    'Invite staff by email for at least one location (operator admin, permission operator:staff). The operator comes from the token, never the body.',
  security: secured,
  request: { body: { required: true, ...json(staffInvitationSchema) } },
  responses: {
    201: { description: 'Invitation sent', ...json(invitationCreatedSchema) },
    401: problemResponse('UNAUTHENTICATED'),
    403: forbidden,
    422: problemResponse('VALIDATION_FAILED'),
  },
});
registry.registerPath({
  method: 'get',
  path: '/v1/fleet/staff',
  summary:
    'Staff of your operator with their locations, and invitations still waiting',
  security: secured,
  responses: {
    200: { description: 'Staff', ...json(staffListSchema) },
    401: problemResponse('UNAUTHENTICATED'),
    403: forbidden,
  },
});
registry.registerPath({
  method: 'patch',
  path: '/v1/fleet/staff/{userId}',
  summary:
    "Change a staff member's locations, or deactivate them: the staff role and locations are removed and their fleet sessions end at once. Existing access tokens keep their old loc until they expire (15 minutes) unless the person is deactivated.",
  security: secured,
  request: {
    params: z.object({ userId: z.uuid() }),
    body: { required: true, ...json(updateStaffSchema) },
  },
  responses: {
    200: {
      description: 'The staff member',
      ...json(staffMemberResponseSchema),
    },
    401: problemResponse('UNAUTHENTICATED'),
    403: forbidden,
    404: problemResponse('NOT_FOUND (also for another operator user)'),
    422: problemResponse('VALIDATION_FAILED'),
  },
});
registry.registerPath({
  method: 'get',
  path: '/v1/auth/invitations/{token}',
  summary: 'Public preview of an invitation link',
  request: { params: z.object({ token: z.string() }) },
  responses: {
    200: { description: 'Invitation', ...json(invitationPreviewSchema) },
    404: problemResponse('NOT_FOUND (unknown, expired, used or revoked)'),
  },
});
registry.registerPath({
  method: 'post',
  path: '/v1/auth/invitations/accept',
  summary:
    'Accept an invitation (single use). A new email creates a verified account with this password; an existing account must give its own password (same throttle as sign-in) and gets the role added. Then sign in to the fleet app.',
  request: { body: { required: true, ...json(acceptInvitationSchema) } },
  responses: {
    204: { description: 'Accepted' },
    401: problemResponse(
      'INVALID_CREDENTIALS (existing account, wrong password)',
    ),
    403: problemResponse('FORBIDDEN (account not active)'),
    404: problemResponse('NOT_FOUND (unknown, expired, used or revoked)'),
    409: problemResponse(
      'CONFLICT (the account belongs to another operator) or EMAIL_TAKEN',
    ),
    422: problemResponse(
      'VALIDATION_FAILED (password rules for a new account)',
    ),
    429: problemResponse('SIGN_IN_BLOCKED, with Retry-After'),
  },
});
registry.registerPath({
  method: 'get',
  path: '/.well-known/jwks.json',
  summary: 'Public signing keys (ES256) for verifying access tokens',
  responses: {
    200: {
      description: 'JWK set',
      ...json(z.object({ keys: z.array(z.record(z.string(), z.unknown())) })),
    },
  },
});
registry.registerPath({
  method: 'get',
  path: '/internal/v1/users/{id}/contact',
  summary:
    'Internal: where to send email to a user (never routed by the gateway)',
  request: { params: z.object({ id: z.uuid() }) },
  responses: {
    200: { description: 'Contact', ...json(contactSchema) },
    404: problemResponse('NOT_FOUND'),
  },
});

/** The service's OpenAPI document as YAML, generated from the same Zod schemas the controllers validate with. */
export function buildOpenApiYaml(): Promise<string> {
  const document = new OpenApiGeneratorV31(
    registry.definitions,
  ).generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'FleetOS Identity Service',
      version: '0.1.0',
      description:
        'Public paths are served through the gateway. Errors are RFC 9457 problem details.',
    },
    servers: [{ url: 'http://localhost:4001' }],
  });
  return format(stringify(document), {
    parser: 'yaml',
    singleQuote: true,
    trailingComma: 'all',
  });
}
