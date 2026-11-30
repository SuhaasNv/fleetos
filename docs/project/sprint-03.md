# Sprint 3: Identity and Authentication

| | |
|---|---|
| Dates | Started 2026-11-29 (ahead of the planned 2026-12-28, at full capacity, owner decision); closed 2026-11-30 |
| Status | Done. All stories built, verified end to end and pushed to `main` (CI green) |
| Notion | [Sprint 3](https://app.notion.com/p/426339c78c3381ddbff7d61fd174e3bb): backlog, status and acceptance criteria live there |
| Related | [ADR-0012 tokens](../adr/0012-authentication-tokens.md) · [Identity ERD](../architecture/04-data-model.md#1-identity-identity_db) · [API conventions](../api/README.md) · [NFR-SEC-001 Argon2id](../requirements/non-functional-requirements.md#nfr-sec-001-password-hashing-with-argon2id-mandatory) |

## Sprint goal

> A customer can register, verify their email, sign in, stay signed in, sign out and reset their password from the customer web app, through the API gateway, with Argon2id hashing and rotating refresh tokens. Everything runs locally on Docker Compose (no cloud until Sprint 10, ADJ-14).

## Demo at the sprint review

Register in the customer web app → verification email arrives in Mailpit → verify → sign in → the access token refreshes silently → sign out → forgot password → reset link in Mailpit → sign in with the new password. Ten wrong passwords in a row block that account from that IP for 15 minutes and send an email.

## Build plan

Builders work in separate git worktrees on non-overlapping files (Rule 0a). The owner merges nothing by hand; the planner merges, runs every check and reports.

| Wave | Builder | Owns | Stories |
|---|---|---|---|
| 0 | Service kit | `packages/nest-kit/**`, adoption in `services/identity-service/src/main.ts` and `app.module.ts` only | Shared NestJS basics for every service |
| 0 | Customer web | `apps/customer-web/**` | 18 (built against this contract, verified end to end after wave 1) |
| 1 | Identity core | `services/identity-service/**` | 11, 12, 13, 14, 15 |
| 1 | Gateway | `services/gateway/**` | 17 |
| 1 | Notification (minimal) | `services/notification-service/**` | FR-NTF-005, 006, 009, 013 |
| 2 | Identity access | `services/identity-service/**` | 16, 38, 50 |
| — | Planner | `docker-compose.yml`, `.github/workflows/**`, root config, docs | Integration, CI services, end-to-end check |

## Contracts between builders

These are fixed for the sprint. A builder that needs a change asks the planner instead of improvising.

### Ports and URLs (local)

| Part | Port | Notes |
|---|---|---|
| Gateway | 4000 | The only public entry point |
| Identity | 4001 | Never called by browsers |
| Notification | 4005 | Internal only |
| Customer web (Vite) | 5173 | Dev server proxies `/v1` to the gateway, so the browser sees one origin |
| PostgreSQL, Redis, Mailpit | 5432, 6379, 1025 (SMTP) / 8025 (UI) | From `docker compose --profile core up` |

### Service kit (`@fleetos/nest-kit`)

Every service uses it, so behaviour is identical everywhere:
- `X-Correlation-Id`: accepted if it is a UUID, otherwise a UUID v7 is generated; set on the response and on every log line; forwarded on outgoing calls.
- Errors: RFC 9457 problem details exactly as in the [API conventions](../api/README.md#error-format) (`type`, `title`, `status`, `code`, `detail`, `correlationId`, `errors`). Unknown errors become `500 INTERNAL_ERROR` with no stack trace in the body.
- Validation: Zod schemas through a pipe; failures return `422 VALIDATION_FAILED` with field errors.
- Logs: JSON (pino) with `service`, `correlationId`, `level`, no personal data (no passwords, tokens or full emails).
- Health: `GET /health` returns `{ "status": "ok" }`; `GET /health/ready` also checks the database (and Redis where used).
- Config: environment variables validated with Zod at start-up; the service refuses to start with missing values.

### Gateway → Identity routing

| Public path | Upstream | Access token |
|---|---|---|
| `POST /v1/auth/register`, `/verify-email`, `/login`, `/refresh`, `/password/forgot`, `/password/reset`, `/mfa/*` (authorised by the `mfaToken`) | Identity, same path | Not required |
| `POST /v1/auth/verify-email/resend`, `/logout`; `GET, PATCH /v1/me`; `POST /v1/me/password`; `GET, DELETE /v1/me/sessions...` | Identity, same path | Required |
| `/internal/**`, `/.well-known/**` | Not routed | — |

- The gateway verifies `Authorization: Bearer` tokens itself (ES256, JWKS from `http://localhost:4001/.well-known/jwks.json`, cached, refetched once when a `kid` is unknown), checks `iss = fleetos-identity`, `exp`, and the audience for the route group (`/v1/...` accepts `fleetos-web`; `/v1/fleet/...` `fleetos-fleet`; `/v1/admin/...` `fleetos-admin`).
- For audiences `fleetos-fleet` and `fleetos-admin` it also rejects a token whose `sid` is in Redis key `revoked:sid:<sid>`.
- It forwards the body, `Cookie` and `Set-Cookie` unchanged, plus `X-Correlation-Id` and `X-Forwarded-For`. It adds `X-User-Id`, `X-Session-Id` and `X-Roles` only after verifying a token, and strips any client-sent copies of those headers.
- Rate limits in Redis (fixed window, per IP): `/v1/auth/login` 20 per minute, `/register` 10 per hour, `/password/forgot` 5 per hour, everything else 300 per minute. Over the limit: `429 RATE_LIMITED` with `Retry-After`.
- Upstream timeout 5 s → `504 UPSTREAM_TIMEOUT`; upstream down → `502 UPSTREAM_UNAVAILABLE`.

### Identity public API (through the gateway)

- `POST /v1/auth/register` `{ email, password, fullName, acceptTerms: true }` → `201 { id, email, fullName, emailVerified: false }`. Duplicate email → `409 EMAIL_TAKEN`. Password rules FR-IAM-010 (15 to 128 characters, not in the common-password list) → `422`.
- `POST /v1/auth/verify-email` `{ token }` → `204`. Invalid, used or expired (RULE-37, 24 h) → `400 TOKEN_INVALID`.
- `POST /v1/auth/verify-email/resend` → `202`, at most 3 per hour per user (`429`).
- `POST /v1/auth/login` `{ email, password, client: "web" | "fleet" | "admin" }` → `200 { accessToken, tokenType: "Bearer", expiresIn: 900, user: { id, email, fullName, emailVerified, roles } }` and sets the refresh cookie. Wrong email or password → `401 INVALID_CREDENTIALS` (same response either way). Blocked → `429 SIGN_IN_BLOCKED` with `Retry-After`. A client the user's roles do not allow (a customer asking for `admin`) → `403 FORBIDDEN`. Wave 2 adds `401 MFA_REQUIRED` with an `mfaToken`.
- `POST /v1/auth/refresh` (cookie only) → same body as login and a new cookie. Missing, expired or revoked → `401 UNAUTHENTICATED`. Reuse of a rotated token after its 10-second grace revokes the whole family and sends the security email.
- `POST /v1/auth/logout` → `204`, revokes the current session and clears the cookie.
- `POST /v1/auth/password/forgot` `{ email }` → always `202`. `POST /v1/auth/password/reset` `{ token, newPassword }` → `204` and every session revoked (RULE-38, 30 min).
- `GET /v1/me`, `PATCH /v1/me` `{ fullName?, phone? }`, `POST /v1/me/password` `{ currentPassword, newPassword }` → `204`, other sessions revoked, security email.
- Refresh cookie: names `fos_rt_web`, `fos_rt_fleet`, `fos_rt_admin`; `HttpOnly; Secure; SameSite=Strict; Path=/v1/auth/refresh`; max age 30 days for web and fleet, 8 hours for admin.

### Tokens (ADR-0012)

- Access token: JWT, ES256, 15 minutes, header `kid`; claims `iss: "fleetos-identity"`, `sub`, `sid`, `aud`, `roles`, `groups` (admins only), `opr` (operator roles only), `iat`, `exp`.
- Signing key: PEM from `JWT_PRIVATE_KEY`; in local development only, if it is missing a key is generated at start-up with a warning. `GET /.well-known/jwks.json` on Identity publishes the public key.
- Refresh token: 256-bit random, base64url, stored as SHA-256 with its session; idle expiry 7 days, absolute 30 days (8 hours for admin).

### Identity → Notification (internal, Sprint 3 only; events replace it in Sprint 7)

- `POST http://localhost:4005/internal/v1/emails` `{ sourceId: uuid, template, recipientUserId, data }` → `202`. `template` is one of `verify-email`, `password-reset`, `password-changed`, `refresh-token-reuse`, `sign-in-blocked`. `data` carries only what the template needs (for example `{ "link": "http://localhost:5173/verify-email?token=..." }`). The same `sourceId` twice sends one email.
- Notification looks up the address at send time: `GET http://localhost:4001/internal/v1/users/{id}/contact` → `{ email, fullName }`; addresses are not stored (NFR-PRIV-003).
- Identity calls with a 2-second timeout and never fails the user's request because email failed; the user can ask for a new link.
- `/internal/**` is never routed by the gateway; locally all ports bind to 127.0.0.1. Cluster network policies come with Kubernetes in Sprint 10.

### Customer web

- React 19, Vite, TypeScript strict, TanStack Query, React Router; H Navy Studio tokens from `docs/design/tokens.json`; the Booked F logo from `docs/design/brand/`.
- Screens: register, "check your email", verify (reads `?token=`), sign in, forgot password, reset (reads `?token=`), a signed-in home showing the user and a sign-out button.
- Access token in memory only; on start-up and on `401` the app calls `/v1/auth/refresh` once, then retries the request. Never `localStorage`.
- Every error shows the problem-details `title`; field errors appear next to their fields. Works at 375, 768 and 1280 px and by keyboard.

### Google sign-in and the new sign-in page (added 2026-11-29, owner request; [ADR-0021](../adr/0021-google-sign-in.md))

- `GET /v1/auth/providers` → `{ "google": true | false }` (public).
- `GET /v1/auth/google/start?client=web` → `302` to Google (public); `404 NOT_FOUND` when Google is not configured.
- `GET /v1/auth/google/callback?code=&state=` → on success sets `fos_rt_web` and `302` to `WEB_BASE_URL/auth/callback`; on failure `302` to `WEB_BASE_URL/sign-in?error=GOOGLE_FAILED` (or `GOOGLE_EMAIL_UNVERIFIED`). The gateway passes `302`, `Location` and `Set-Cookie` through unchanged.
- Web: `/auth/callback` calls `/v1/auth/refresh` and goes home; the sign-in and register screens show "Continue with Google" only when `providers.google` is true.
- Sign-in page design: the Ebolt-style centred card from `docs/design/inspiration/signin-sky-card-ebolt.jpg` in H Navy Studio (pale blue-grey sky, white card, icon tile, inputs with leading icons, password show/hide, navy button, "or" divider, Google button). Register, forgot and reset use the same card.

### Wave 2: roles, admin MFA, sessions (added 2026-11-30)

**Roles and permissions (story 16, FR-IAM-012, 013).** Identity keeps one role-to-permission map in code (`CUSTOMER`, `OPERATOR_ADMIN`, `OPERATOR_STAFF`, `PLATFORM_ADMIN`; admin groups `SUPPORT`, `FINANCE`, `OPERATIONS`, `SUPER_ADMIN` add permissions for platform admins). A Nest guard `@RequirePermission('...')` checks the verified token; operator roles also carry `opr` and may act only on that operator (`NOT_FOUND` otherwise, never `FORBIDDEN`, NFR-SEC-005). A one-off command creates the first platform admin locally: `pnpm --filter @fleetos/identity-service admin:create --email <e> --name <n>` (prints nothing secret; the admin sets a password through "Forgot password").

**Admin MFA (story 38, FR-IAM-017, 019).**
- `POST /v1/auth/login` with `client: "admin"` for a `PLATFORM_ADMIN`: if MFA is set up → `401 MFA_REQUIRED { mfaToken }`; if not → `401 MFA_SETUP_REQUIRED { mfaToken }`. No session is created yet. `mfaToken` is random, single use, 5 minutes, stored hashed in Redis.
- `POST /v1/auth/mfa/setup { mfaToken }` → `{ otpauthUri, secret }` (TOTP, SHA-1, 6 digits, 30 s; secret encrypted at rest with `MFA_ENCRYPTION_KEY`, AES-256-GCM).
- `POST /v1/auth/mfa/confirm { mfaToken, code }` → `{ recoveryCodes: [10 codes] }` shown once and stored hashed; then the user signs in again.
- `POST /v1/auth/mfa/verify { mfaToken, code | recoveryCode }` → the normal login response and refresh cookie `fos_rt_admin`. Wrong codes count toward the sign-in throttle; a used recovery code cannot be reused; codes are accepted with ±1 step drift and never twice in the same step.
- Admin sessions: 15 minutes idle, 8 hours absolute (FR-IAM-019); revoked admin sessions go to the Redis revocation list.

- Errors: `401 MFA_TOKEN_INVALID` (missing, expired or used `mfaToken`), `401 INVALID_MFA_CODE`, `409 MFA_SETUP_NOT_STARTED` (confirm before setup).
- Local setup: set `MFA_ENCRYPTION_KEY` in `services/identity-service/.env` (`openssl rand -base64 32`; development generates a temporary key with a warning, production refuses to start without it). Create the first admin with `admin:create`, then set its password through "Forgot password" and sign in with `client: "admin"` to enrol TOTP.
- A platform admin who signs in with `client: "web"` gets an ordinary customer-audience token with no admin permissions; admin permissions exist only in `fleetos-admin` tokens.

**Your sessions (story 50, FR-IAM-006).**
- `GET /v1/me/sessions` → `{ items: [{ id, current, client, userAgent, ipPrefix, createdAt, lastUsedAt }] }`, newest first, only active sessions.
- `DELETE /v1/me/sessions/{id}` → `204`; ending the current one also clears the refresh cookie. Another user's session ID → `404`.
- `DELETE /v1/me/sessions?scope=others` → `204`, ends every session except the current one.

**Change-password throttle.** Wrong `currentPassword` on `POST /v1/me/password` counts toward the same per-account throttle as sign-in; at the limit → `429 SIGN_IN_BLOCKED`.

**Customer web.** An account page at `/` in the H Navy Studio style: profile summary, email status with resend, "Your sessions" list (this device marked, "Sign out" per row, "Sign out of all other devices"), and sign out.

## Definition of Done for this sprint

The [Definition of Done in Notion](https://app.notion.com/p/426339c78c33816eaaa6d8adf37f9d74), plus: Argon2id parameters benchmarked on this Mac and recorded in a new ADR; an OpenAPI file per service generated from its Zod schemas; unit tests for every rule above and integration tests against the Compose PostgreSQL and Redis.

## Risks

- Scope is 44 points (R-24 capacity): wave 2 (stories 16, 38, 50) moves to Sprint 4 if wave 1 runs long.
- Disk space: check at least 10 GB free before Docker work (Sprint 2 retro).

## Sprint review (2026-11-30)

| Item | Result |
|---|---|
| Sprint goal met | Yes. Register, verify, sign in, stay signed in, sign out and reset work from the customer web app through the gateway, with Argon2id and rotating refresh tokens, all on Docker Compose |
| Demo | Run end to end against the real services (not mocks): register, verification email in Mailpit, verify, sign in, refresh survives a reload, sign out, forgot and reset, old password refused; ten wrong passwords block the account from that IP for 15 minutes with an email; Google sign-in in the owner's Chrome; admin TOTP enrolment and sign-in with one-time recovery codes; "sign out of all other devices" ends the other sessions |
| Delivered | Stories 11 to 18, 38 and 50, plus the service kit, the minimal notification service, Google sign-in (ADR-0021), Argon2id parameters from a benchmark (ADR-0020: 192 MiB, 2 iterations, about 164 ms), roles and permissions, and the account page. Tests: 263 backend (identity 157, gateway 39, notification 21, kit 13) and 33 web |
| Changes requested by the owner | Sign-in page in the Ebolt sky-card style; "Continue with Google"; verified screen centred, then an animated seal badge (dot grows into the badge, check draws, ring pulses); background rings that radiate slowly; every document and story kept in Notion |
| Open decisions | A platform admin can sign in to the customer app without TOTP (that token has no admin permissions); a customer promoted to admin keeps both roles in the admin token. Both left as built until the owner decides |
| Not done | No Docker images for gateway and notification yet; the identity image needs a migration step; no automated end-to-end test in CI |

## Retrospective

| Went well | Did not go well | One change for Sprint 4 |
|---|---|---|
| Contracts written into this document before building let three builders work in parallel with only small integration fixes | One of my CSS edits deleted the input, divider and Google button styles; the owner saw the broken sign-in page before I did | After any style change, screenshot every screen that shares the stylesheet at 375 and 1280 px before reporting |
| Running the real stack end to end caught four bugs that unit tests could not: two services overwriting one shared Prisma client, an empty JWT key in `.env.example` stopping Identity, a missing `unblockAt` field, and an 8-second Mailpit delay | Those four bugs were found by hand; CI only runs each service's own tests | Add an automated end-to-end smoke test (real services, real database, a browser) to CI |
| Owner feedback on the UI was fast and specific, with reference images | A client secret was pasted into chat | Ask for secrets as a file path, never as text, and write them straight into git-ignored `.env` files |

