# 0021. Google sign-in with OpenID Connect, handled by Identity

| | |
|---|---|
| Status | Accepted (owner request, 2026-11-29) |
| Date | 2026-11-29 |
| Requirements | FR-IAM-001, 003, NFR-SEC-002, 003, [ADR-0012](0012-authentication-tokens.md), [ADR-0020](0020-argon2id-parameters.md) |

## Context

The owner asked for "Continue with Google" on the customer sign-in page. Customers should not need a password to rent a car. FleetOS already issues its own access and refresh tokens (ADR-0012); Google must only prove who the person is.

## Problem

How does a Google account become a FleetOS session without weakening the token design, and what happens when the Google email matches an existing FleetOS account?

## Decision

- **Protocol**: OpenID Connect authorization code flow with PKCE (S256), `state` and `nonce`, scopes `openid email profile`. Identity is the OIDC client (a confidential client with a client secret); the browser never sees Google tokens.
- **Flow**: the web app links to `GET /v1/auth/google/start?client=web` → Identity stores `state`, `nonce`, the PKCE verifier and the client in Redis for 10 minutes and redirects to Google → Google redirects to `GET /v1/auth/google/callback` → Identity exchanges the code, verifies the ID token (signature from Google's JWKS, `iss`, `aud` = our client ID, `exp`, `nonce`), requires `email_verified: true`, then signs the user in exactly like a password sign-in: a FleetOS session, the `fos_rt_web` refresh cookie, and a redirect to `WEB_BASE_URL/auth/callback`. The web app then gets its access token through the normal `/v1/auth/refresh`. Errors redirect to `WEB_BASE_URL/sign-in?error=<code>`.
- **Same origin**: locally the redirect URI is `http://localhost:5173/v1/auth/google/callback` (through the Vite proxy and the gateway), so the refresh cookie is set for the web app's origin.
- **Accounts**: a new `user_identity` table (`provider`, `subject`, `user_id`, unique on provider and subject). Matching order:
  1. A known Google `sub` signs in to its linked user.
  2. Otherwise an existing user with the same email: if that account's email is verified, the Google identity is linked. If it is **not** verified, the Google identity is linked, the email is marked verified, **the old password is removed and every session revoked**. This stops a pre-registration takeover, where someone registers the victim's address with their own password and waits for the victim to sign in with Google.
  3. Otherwise a new `CUSTOMER` with a verified email and no password.
- **Passwordless accounts**: `password_hash` becomes nullable. A password sign-in to an account without a password gets the usual `401 INVALID_CREDENTIALS`; "Forgot password" lets the person set one.
- **Customers only for now**: Google sign-in issues `fleetos-web` sessions. Operator and admin apps keep passwords and MFA (FR-IAM-017).
- **Off unless configured**: without `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, `GET /v1/auth/providers` returns `{ "google": false }`, the web app hides the button and the start route returns `404`.
- The audit log records `user.google_linked` and `user.google_sign_in`.

## Alternatives considered

| Option | Why not |
|---|---|
| Google Identity Services one-tap in the browser, ID token posted to Identity | Puts Google's script on our pages and gives a weaker CSRF story; the redirect flow works everywhere and keeps tokens server-side |
| A hosted identity provider (Auth0, Clerk, Firebase Auth) | Replaces the token design already built and tested in Sprint 3; adds a vendor and cost |
| Refuse sign-in when the email already exists | Safe but frustrating; linking with the takeover rule above is equally safe |

## Consequences

- One more table and two public routes on Identity; the gateway routes them like other auth routes (redirects pass through unchanged).
- The owner creates an OAuth client in Google Cloud Console (web application, redirect URI above) and puts the client ID and secret in `services/identity-service/.env`; they are never committed.
- Facebook and Apple buttons from the reference designs are not added.

## Trade-offs

A small amount of OIDC code in Identity instead of a library-heavy integration; it is limited to one provider and covered by tests against a fake Google.
