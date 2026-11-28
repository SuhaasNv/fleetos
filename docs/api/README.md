# API Contracts

| | |
|---|---|
| Status | Draft v0.1 (Sprint 2) |
| Last updated | 2026-11-28 |
| Related | [Functional requirements, FR-API](../requirements/functional-requirements.md#11-api-conventions-fr-api-context-gateway-and-all-services) · [ADR-0010](../adr/0010-prisma-orm-and-zod-validation.md) · [ADR-0012](../adr/0012-authentication-tokens.md) · [Service boundaries](../architecture/03-service-boundaries.md) |

This is the public API as the three frontends and the assistant see it through the gateway. Each service publishes its own OpenAPI file generated from its Zod schemas; the drafts here are the contract the code must match (FR-API-005). Detailed drafts: [booking-service.openapi.yaml](booking-service.openapi.yaml), [payment-service.openapi.yaml](payment-service.openapi.yaml).

## 1. Conventions

| Topic | Rule |
|---|---|
| Base path and version | `https://api.<domain>/v1/...`; a breaking change needs `/v2` (FR-API-001) |
| Route groups | `/v1/...` customer and public; `/v1/fleet/...` operator roles; `/v1/admin/...` platform admins only (token audience `fleetos-admin`) |
| Format | JSON, `camelCase` fields, ISO 8601 timestamps in UTC with `Z`, money as `{ "amountMinor": 29103, "currency": "SGD" }` |
| Authentication | `Authorization: Bearer <access token>`; refresh only through the cookie on `/v1/auth/refresh` |
| Correlation | `X-Correlation-Id` accepted if it is a UUID, otherwise generated; always returned (FR-API-003) |
| Idempotency | `Idempotency-Key` header (UUID) required on booking creation, payment initiation, cancellation and refund decisions (FR-API-006). Same key and same body returns the first result; same key and a different body returns `409 IDEMPOTENCY_KEY_REUSED` |
| Pagination | Cursor based: `?limit=20&cursor=...`, response `{ "items": [...], "nextCursor": "..." }`; `limit` at most 50 (FR-API-004) |
| Optimistic locking | Editable resources return `ETag: "v<version>"`; updates send `If-Match`; a stale version returns `412 PRECONDITION_FAILED` |
| Errors | RFC 9457 problem details (FR-API-002), see below |
| Rate limits | `429` with `Retry-After`; limits per route group (NFR-SEC-004) |

### Error format

```json
{
  "type": "https://docs.fleetos.dev/errors/vehicle-not-available",
  "title": "This car was just booked for these dates",
  "status": 409,
  "code": "VEHICLE_NOT_AVAILABLE",
  "detail": "Toyota Corolla Altis is no longer free from 12 Dec 10:00 to 15 Dec 10:00.",
  "correlationId": "0193b2c4-...",
  "errors": []
}
```

`code` is stable and documented; `title` and `detail` are for people. Validation failures return `422 VALIDATION_FAILED` with `errors: [{ "field": "returnAt", "code": "RETURN_BEFORE_PICKUP", "message": "..." }]`.

### Common error codes

| Code | HTTP | Meaning |
|---|---|---|
| `UNAUTHENTICATED` | 401 | Missing or expired token |
| `FORBIDDEN` | 403 | Signed in but not allowed |
| `NOT_FOUND` | 404 | Does not exist, **or belongs to someone else** (never reveal another user's or operator's resources, NFR-SEC-005) |
| `EMAIL_NOT_VERIFIED` | 403 | Booking needs a verified email (RULE-15) |
| `STEP_UP_REQUIRED` | 401 | Sensitive admin action needs a fresh MFA check (FR-IAM-018) |
| `VALIDATION_FAILED` | 422 | Field errors |
| `VEHICLE_NOT_AVAILABLE` | 409 | Lost the race or the car became unavailable |
| `PENDING_LIMIT_REACHED` | 409 | Too many unpaid holds (RULE-12) |
| `HOLD_EXPIRED` | 409 | The 15-minute hold ended |
| `PAYMENT_IN_PROGRESS` | 409 | An attempt is still being confirmed (RULE-13) |
| `ATTEMPT_LIMIT_REACHED` | 409 | Third failed attempt (RULE-13) |
| `INVALID_STATE` | 409 | Action not allowed in the booking's current state |
| `IDEMPOTENCY_KEY_REUSED` | 409 | Same key, different request |
| `RATE_LIMITED` | 429 | Too many requests |

## 2. Endpoint catalogue

### Identity (`/v1/auth`, `/v1/me`, `/v1/admin/users`)

| Method and path | Who | Purpose | Requirements |
|---|---|---|---|
| `POST /v1/auth/register` | Guest | Create customer account | FR-IAM-001 |
| `POST /v1/auth/verify-email` | Guest | Use verification token | FR-IAM-002 |
| `POST /v1/auth/verify-email/resend` | Customer | New link (3 per hour) | FR-IAM-002 |
| `POST /v1/auth/login` | Anyone | Password sign-in; returns access token, sets refresh cookie; may return `MFA_REQUIRED` | FR-IAM-003, 017 |
| `POST /v1/auth/mfa/verify` | Signed-in user | Complete MFA or step-up | FR-IAM-017, 018 |
| `POST /v1/auth/refresh` | Cookie holder | Rotate refresh token | FR-IAM-004 |
| `POST /v1/auth/logout` | Signed in | Revoke session | FR-IAM-005 |
| `POST /v1/auth/password/forgot`, `/reset` | Anyone | Password reset | FR-IAM-007 |
| `GET, PATCH /v1/me` | Signed in | Profile | FR-IAM-009 |
| `POST /v1/me/password` | Signed in | Change password | FR-IAM-008 |
| `GET /v1/me/sessions`, `DELETE /v1/me/sessions/{id}` | Signed in | Sessions | FR-IAM-006 |
| `POST /v1/fleet/staff/invitations` | Operator admin | Invite staff | FR-IAM-014 |
| `GET /.well-known/jwks.json` | Services | Public signing keys | ADR-0012 |
| `GET, PATCH /v1/admin/users/{id}`, `POST .../suspend`, `.../roles` | Platform admin | User management | FR-ADM-001 to 003 |
| `GET /v1/admin/audit` | Platform admin | Audit search | FR-ADM-010 |

### Fleet (`/v1/catalog`, `/v1/fleet`, `/v1/admin/operators`)

| Method and path | Who | Purpose | Requirements |
|---|---|---|---|
| `GET /v1/catalog/locations`, `/categories` | Anyone | Reference data for search | FR-AVL-001 |
| `GET, POST /v1/fleet/vehicles`, `GET, PATCH /v1/fleet/vehicles/{id}` | Operator admin | Vehicles | FR-FLT-001 to 005 |
| `POST /v1/fleet/vehicles/{id}/photos` | Operator admin | Upload photo | FR-FLT-006 |
| `POST /v1/fleet/vehicles/{id}/listing`, `DELETE ...` | Operator admin | List or unlist | FR-FLT-004 |
| `PUT /v1/fleet/vehicles/{id}/status` | Operator admin | Operational status | FR-FLT-013 |
| `POST /v1/fleet/vehicles/{id}/maintenance` | Operator admin | Schedule window (Booking checks conflicts) | FR-FLT-014, 015 |
| `GET, POST, PATCH /v1/fleet/locations` | Operator admin | Locations | FR-FLT-008 |
| `PATCH /v1/fleet/operator` | Operator admin | Profile, turnaround buffer | FR-FLT-010, 011 |
| `POST /v1/admin/operators`, `.../suspend` | Platform admin | Onboard, suspend | FR-ADM-004, 005 |
| `GET, POST, PATCH /v1/admin/categories` | Platform admin | Categories | FR-FLT-007 |

### Booking (`/v1/search`, `/v1/quotes`, `/v1/bookings`, `/v1/fleet/bookings`)

See the [OpenAPI draft](booking-service.openapi.yaml) for full schemas.

| Method and path | Who | Purpose | Requirements |
|---|---|---|---|
| `GET /v1/search/vehicles` | Anyone | Available cars for location and dates, with totals | FR-AVL-001 to 005, FR-PRC-003 |
| `GET /v1/vehicles/{id}` | Anyone | Details, rating, reviews | FR-AVL-006 |
| `POST /v1/quotes` | Anyone | Price breakdown for vehicle and dates | FR-PRC-001 |
| `POST /v1/bookings` | Verified customer | Create hold (`Idempotency-Key`) | FR-BKG-001 to 004 |
| `GET /v1/bookings`, `GET /v1/bookings/{id}` | Customer | My bookings, details, payment and refund status | FR-BKG-013, 014 |
| `GET /v1/bookings/{id}/cancellation-preview` | Customer | Refund amount and tier | FR-BKG-011 |
| `POST /v1/bookings/{id}/cancel` | Customer | Cancel (`Idempotency-Key`) | FR-BKG-009, 010 |
| `POST /v1/bookings/{id}/arrived` | Customer | "I've arrived" | FR-BKG-024 |
| `POST /v1/bookings/{id}/review` | Customer | Review a completed rental | FR-REV-001 |
| `GET /v1/fleet/today` | Operator staff | Today's pickups and returns | FR-OPS-001 |
| `GET /v1/fleet/bookings`, `GET /v1/fleet/bookings/{id}` | Operator roles | Search, details | FR-OPS-002 to 004 |
| `POST /v1/fleet/bookings/{id}/pickup`, `/return`, `/no-show` | Operator staff | Counter actions | FR-BKG-016 to 018 |
| `POST /v1/fleet/bookings/{id}/cancel` | Operator admin | Operator cancellation | FR-BKG-012 |
| `POST /v1/fleet/bookings/{id}/replacement` | Operator admin | Offer replacement car | FR-BKG-022 |
| `GET /v1/fleet/analytics` | Operator admin | Utilisation and revenue | FR-OPS-005, 006 |
| `GET /v1/admin/bookings`, `/{id}/timeline` | Platform admin | Search, timeline | FR-ADM-006, 007 |
| `PUT /internal/v1/vehicles/{id}/maintenance-blocks/{maintenanceId}` | Fleet service only | Create or move a maintenance block | RULE-33 |

### Payment (`/v1/payments`, `/v1/refund-reviews`, `/webhooks`, `/v1/admin/payments`)

See the [OpenAPI draft](payment-service.openapi.yaml).

| Method and path | Who | Purpose | Requirements |
|---|---|---|---|
| `POST /v1/bookings/{bookingId}/payments` | Customer | Start a payment attempt (`Idempotency-Key`) | FR-PAY-001, 002 |
| `GET /v1/bookings/{bookingId}/payments` | Customer | Payment and refund status | FR-PAY-010, 016 |
| `POST /webhooks/payment-provider` | Provider | Signed result notification (raw body) | FR-PAY-004 |
| `POST /v1/refund-reviews` | Customer | Ask for a refund review | FR-PAY-011 |
| `GET /v1/admin/payments`, `/{id}` | Platform admin (Finance) | Payments, attempts, webhooks | FR-ADM-008, 037 |
| `POST /v1/admin/refund-reviews/{id}/decision` | Platform admin (Finance, step-up) | Approve or reject | FR-PAY-012 |
| `POST /v1/admin/payments/{id}/refunds` | Platform admin (Finance, step-up) | Manual refund | FR-PAY-014 |
| `GET /v1/admin/reconciliation/runs` | Platform admin | Reports | FR-ADM-012 |

### Notification and Assistant

| Method and path | Who | Purpose | Requirements |
|---|---|---|---|
| `GET /v1/admin/notifications` | Platform admin | Delivery log | FR-NTF-012 |
| `POST /v1/admin/notifications/{id}/resend` | Platform admin (Support) | Resend | FR-ADM-042 |
| `POST /v1/assistant/conversations` | Signed in | Start a conversation | FR-AI-001 |
| `POST /v1/assistant/conversations/{id}/messages` | Signed in | Send a message; response streamed as server-sent events | FR-AI-002 |
| `GET, DELETE /v1/assistant/conversations/{id}` | Signed in | Read or delete | FR-AI-008 |
| `POST /v1/assistant/messages/{id}/feedback` | Signed in | Thumbs up or down | FR-AI-009 |

Paths under `/internal/` are reachable only inside the cluster (network policy), never through the public gateway.
