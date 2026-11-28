# 0012. Asymmetric JWT access tokens, rotating opaque refresh tokens

| | |
|---|---|
| Status | Accepted (gate G2, 2026-11-28) |
| Date | 2026-11-28 |
| Requirements | FR-IAM-003, FR-IAM-004, FR-IAM-013, FR-IAM-017 to 019, NFR-SEC-001 to 003, FR-ADM-016 |

## Context

Seven backends and three frontends must agree on who the caller is, without every request calling Identity. Admin sessions need stricter rules than customer sessions. Passwords use Argon2id (ADR not needed: an owner requirement, NFR-SEC-001).

## Problem

What token design gives fast verification everywhere, quick revocation where it matters, and safe storage in browsers?

## Decision

**Access token**: JWT, 15 minutes, signed by Identity with **ES256** (ECDSA P-256). Claims: `sub`, `sid` (session), `roles`, `groups` (admin permission groups), `opr` (operator ID, operator roles only), `aud` (`fleetos-web`, `fleetos-fleet` or `fleetos-admin`), `exp`, `iat`, `kid`. Identity publishes its public keys at `/.well-known/jwks.json`; keys rotate every 90 days with overlap.

**Verification**: the gateway verifies every token and checks `aud` against the route group (admin routes accept only `fleetos-admin`). Services verify again with the cached JWKS (defence in depth) and do resource-level authorisation themselves.

**Refresh token**: 256-bit random, stored as a SHA-256 hash with its session family. Rotated on every use; reuse of a rotated token revokes the family (FR-IAM-004), with a 10-second grace that returns the same new token so parallel tabs don't trip it. Lifetime 30 days (7 days idle) for customers and operators, 8 hours for admins. Held in an `HttpOnly; Secure; SameSite=Strict` cookie, path `/v1/auth/refresh`, with a distinct cookie name per app.

**Revocation**: refresh revocation is immediate. For admin and operator APIs the gateway also checks `sid` against a revocation list in Redis (ADR-0009), so suspension takes effect within seconds; customer access tokens expire within 15 minutes.

**MFA**: TOTP for platform admins (mandatory) and operator admins (Should). Step-up actions require an MFA check within the last 5 minutes, recorded as an `amr`/`auth_time` claim in a short-lived step-up token.

## Alternatives considered

| Option | Why not |
|---|---|
| HS256 shared secret | Every service would hold the signing secret, so any compromised service could mint tokens |
| Opaque access tokens checked against Identity on every call | Simple revocation, but adds a synchronous hop to every request and makes Identity a bottleneck |
| Server sessions with cookies only | Works for browsers; harder for the assistant's tool calls and service-to-service verification |
| EdDSA (Ed25519) | Smaller and faster; ES256 chosen for broader library support in the gateway and services. Revisit if libraries allow |
| Tokens in `localStorage` | Readable by any injected script (XSS) |

## Consequences

- No service needs a secret to verify tokens; Identity's private key is the only signing key.
- Customer revocation is bounded by 15 minutes; admin and operator revocation is near-instant.

## Trade-offs

Two mechanisms for revocation (token expiry and a Redis list) instead of one; the list is small (revoked admin and operator sessions only) and expires entries after 15 minutes.
