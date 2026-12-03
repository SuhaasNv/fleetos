# Sprint 4: Fleet Management

| | |
|---|---|
| Dates | Planned 2026-12-01 to 2026-12-12 (ahead of the roadmap's 2027-01-11, full capacity) |
| Status | Closed (review accepted by the owner 2026-12-03; candidate v0.4.0-rc.1) |
| Notion | [Sprint 4](https://app.notion.com/p/426339c78c3381f1bbccd296ae3643ee): backlog, status and acceptance criteria live there |
| Related | [Fleet ERD](../architecture/04-data-model.md#2-fleet-fleet_db) · [API catalogue](../api/README.md) · [Business rules](../requirements/business-rules.md) · [ADR-0022 photos](../adr/0022-vehicle-photo-storage.md) · [Sprint 3](sprint-03.md) |

## Sprint goal

> A platform admin onboards a rental company and invites its first operator admin. That operator admin accepts the invitation, sets up locations with opening hours, adds vehicles with photos and a daily rate, lists them, schedules maintenance and invites counter staff limited to some locations. Everything runs locally on Docker Compose.

## Demo at the sprint review

1. Admin signs in to the admin app (password and TOTP), creates the operator "Demo Rentals" and invites its first admin. The invitation email arrives in Mailpit.
2. The operator admin accepts it, sets a password and lands in the fleet app.
3. Adds two locations (Singapore time zone, opening hours), then a vehicle with three photos. Listing is refused until a cover photo exists, then succeeds.
4. Schedules a maintenance window; the vehicle shows "In maintenance" for that period.
5. Invites a staff member limited to one location; the staff member accepts and sees only that location's vehicles, read-only.
6. A second operator's admin cannot see or change Demo Rentals' vehicles (the API answers `404`).
7. CI runs the new end-to-end smoke test (Sprint 3 retro).

## Scope

**Stories** (Notion): 19 vehicles with photos and rate (8), 20 locations and opening hours (5), 21 maintenance windows (5), 22 invite staff limited to locations (3), 23 admin onboards an operator and invites its first admin (3). Total 24 points.

**Tasks added in planning:**

| Task | Points | Why |
|---|---|---|
| Shared auth package `@fleetos/auth` (token check with JWKS, claims, permission map, `RequirePermission`, operator scoping), moved out of Identity | 3 | Fleet needs exactly what Identity already has; two real users now |
| Fleet service skeleton: Prisma on `fleet_db`, categories (seeded, admin-managed), operator profile and turnaround buffer, vehicle status and retirement | 5 | FR-FLT-005, 007, 010, 011, 013; the stories assume these exist |
| Fleet web app (`apps/fleet-web`): sign in, accept invitation, locations, vehicles, photos, maintenance, staff | 8 | Roadmap ADJ-1: each backend sprint ships a plain but working UI |
| Minimal admin web app (`apps/admin-web`): sign in with TOTP, operators (create, invite), categories | 5 | Story 23 needs a screen; the full admin dashboard stays in Sprint 9 |
| End-to-end smoke test in CI (Playwright, real services, Compose) | 3 | Sprint 3 retro |
| Docker images for gateway and notification; migration step for identity | 2 | Sprint 3 review "not done" |
| Release workflow per ADR-0023: images pushed to GitHub Container Registry as `sha-<12>`, `workflow_dispatch` that tags `vX.Y.Z-rc.N` / `vX.Y.Z` on a green commit, adds version tags to the same images and writes the GitHub Release; version and commit in `/health` and the app footers; `v*` tag ruleset | 3 | ADR-0023 accepted 2026-12-02 |
| Strict gates, Sprint 4 part (ADR-0024): PR-only `main` ruleset, immutable releases, dependency review, actionlint and zizmor in CI | 2 | ADR-0024 accepted 2026-12-03 |

Total about 50 points, within one sprint at full capacity (50 hours). If it runs long, the admin web app shrinks to the operators page and categories move to a seeded list only.

**Not in this sprint:** events to Booking (Sprint 5), maintenance blocks in Booking and the overlap check against bookings (Sprint 6, RULE-33), moving a vehicle between locations with future bookings (RULE-34 needs Booking), operator suspension (Sprint 9).

## Build plan

| Wave | Builder | Owns | Delivers |
|---|---|---|---|
| 0 | Auth package | `packages/auth/**`, Identity's imports of it | Shared token and permission code; Identity unchanged in behaviour |
| 1 | Fleet service | `services/fleet-service/**`, gateway route lines | Operators, locations, categories, vehicles, photos, maintenance, catalogue |
| 1 | Identity invitations | `services/identity-service/**`, `services/notification-service/**` (templates) | Operator and staff invitations, acceptance, staff locations in tokens |
| 1 | Fleet web | `apps/fleet-web/**` | Operator screens |
| 1 | Admin web | `apps/admin-web/**` | Admin sign-in with TOTP, operators, categories |
| 2 | Planner | Compose, CI, Dockerfiles, end-to-end test, docs | Integration and the smoke test |

## Contracts between builders

### Ports

| Part | Port |
|---|---|
| Fleet service | 4002 |
| Fleet web (Vite, proxies `/v1` to the gateway) | 5174 |
| Admin web (Vite, proxies `/v1` to the gateway) | 5175 |

### Tokens and permissions

- Operator tokens (`aud: fleetos-fleet`) carry `opr` (operator ID). Staff tokens also carry `loc`: the IDs of their assigned locations.
- Permissions (in `@fleetos/auth`): `fleet:read` (operator admin and staff), `fleet:manage` (operator admin), `operator:staff` (operator admin), `operators:manage` and `categories:manage` (platform admin, groups `OPERATIONS` and `SUPER_ADMIN`).
- Another operator's resource answers `404 NOT_FOUND`, never `403` (NFR-SEC-005). Staff asking for a location outside `loc` also get `404`.

### Fleet API (through the gateway)

Lists are cursor-paginated (`limit` at most 50). Editable resources return `ETag: "v<version>"`; updates send `If-Match` and get `412` on a stale version. Money is `{ amountMinor, currency: "SGD" }`.

- `GET /v1/catalog/categories`, `GET /v1/catalog/locations` (active locations of active operators), `GET /v1/catalog/photos/{key}`: public.
- `GET, PATCH /v1/fleet/operator`: profile (display name, contact email and phone) and `turnaroundBufferMinutes` 0 to 1440 (RULE-09, default 120).
- `GET, POST /v1/fleet/locations`, `GET, PATCH /v1/fleet/locations/{id}`: name, address, latitude, longitude, IANA `timezone` (validated against the runtime's list), `openingHours` `{ "mon": [{ "open": "08:00", "close": "20:00" }], ... }` (closed days are empty arrays; open before close), contact phone, `active`.
- `GET, POST /v1/fleet/vehicles`, `GET, PATCH /v1/fleet/vehicles/{id}`: RULE-30 registration number unique across the platform (stored uppercase without spaces; duplicate `409 REGISTRATION_TAKEN`), make, model, year, category, transmission (`AUTOMATIC`, `MANUAL`), fuel type (`PETROL`, `DIESEL`, `HYBRID`, `ELECTRIC`), seats, doors, luggage, daily rate (`> 0`), location (same operator), description. Created unlisted. List filters: location, category, status, listed, `q` (plate or model).
- `POST /v1/fleet/vehicles/{id}/photos` (multipart, one file, at most 5 MB; at most 10 per vehicle, else `409 PHOTO_LIMIT`), `PATCH .../photos/{photoId}` (`position`, `isCover`), `DELETE .../photos/{photoId}`. Processing per ADR-0022.
- `POST /v1/fleet/vehicles/{id}/listing` and `DELETE .../listing`: listing needs every required field and a cover photo (RULE-31), else `422 LISTING_INCOMPLETE` with the missing fields in `errors`.
- `PUT /v1/fleet/vehicles/{id}/status` `{ status: "ACTIVE" | "IN_MAINTENANCE" | "RETIRED" }`: retiring unlists, sets `retired_at` and cannot be undone (RULE-32).
- `GET, POST /v1/fleet/vehicles/{id}/maintenance`, `POST .../maintenance/{mid}/complete`, `.../cancel`: start, end (`end > start`), type (`SERVICE`, `REPAIR`, `INSPECTION`, `OTHER`), note. Overlapping windows on the same vehicle `409 MAINTENANCE_OVERLAP`. The booking-conflict check (RULE-33) arrives with Booking in Sprint 6.
- `GET, POST /v1/admin/categories`, `PATCH /v1/admin/categories/{id}`: a category in use cannot be deleted. Seeded: Economy, Compact, Sedan, SUV, MPV, Premium, Van.
- `GET, POST /v1/admin/operators`, `GET /v1/admin/operators/{id}`: create with name, contact email and phone; status starts `INVITED` and becomes `ACTIVE` the first time one of its operator admins calls the fleet API.
- Every write is audited (who, what, which resource), as Identity does.

### Identity: invitations

- `POST /v1/admin/operators/{operatorId}/invitations` `{ email, fullName }`: platform admin invites the first operator admin (role `OPERATOR_ADMIN`).
- `POST /v1/fleet/staff/invitations` `{ email, fullName, locationIds }`: operator admin invites staff (role `OPERATOR_STAFF`). `GET /v1/fleet/staff`, `PATCH /v1/fleet/staff/{userId}` (`locationIds`, `active`).
- Invitations are single-use random tokens stored hashed, valid 72 hours (RULE-39); re-inviting the same email replaces the old invitation.
- `GET /v1/auth/invitations/{token}`: public preview `{ operatorName, role, email, expiresAt }` (`404` when invalid or expired).
- `POST /v1/auth/invitations/accept` `{ token, fullName, password }`: creates the account with a verified email and the role bound to the operator. If an account with that email exists, `password` must be its password and the role is added. Then the person signs in to the fleet app.
- Emails: new notification templates `operator-invitation` and `staff-invitation`. Because the invitee has no account yet, the request carries `recipientEmail` instead of `recipientUserId` (used once, never stored). Links: `FLEET_WEB_BASE_URL/accept-invitation?token=...` (default `http://localhost:5174`).
- Identity does not call Fleet: the admin app sends the operator name it already has into the invitation request, and Identity stores it with the invitation for the preview and the email.

### Gateway

- New route lines: `/v1/catalog/**` (public, Fleet), `/v1/fleet/**` except `/v1/fleet/staff/**` (Fleet), `/v1/fleet/staff/**` (Identity), `/v1/admin/categories/**` and `/v1/admin/operators` plus `/v1/admin/operators/{id}` (Fleet), `/v1/admin/operators/{id}/invitations` (Identity), `/v1/auth/invitations/**` (public, Identity).
- Body limit 6 MB on `POST /v1/fleet/vehicles/*/photos` only.

### Apps

- Same look as the customer app (H Navy Studio, the sky-card sign-in). The sign-in card, API client and design tokens move into a small shared package so the three apps do not copy each other.
- Fleet web signs in with `client: "fleet"`; admin web with `client: "admin"` and the TOTP steps (setup with the `otpauth` URI shown as a QR code, confirm with recovery codes shown once, then verify).

## Definition of Done for this sprint

The [Definition of Done in Notion](https://app.notion.com/p/426339c78c33816eaaa6d8adf37f9d74), plus: Fleet's OpenAPI file generated from its Zod schemas; authorisation tests for every Fleet endpoint (another operator `404`, staff read-only and location-limited); photos verified to have no EXIF or GPS data after upload; the end-to-end smoke test green in CI; screenshots of every changed screen at 375 and 1280 px before reporting (Sprint 3 retro).

## Risks

- Scope is about 50 points: the fallbacks are listed under Scope.
- `sharp` native binaries on CI and in containers: pin the version and build images on the same base as CI.
- Three web apps now: the shared package must stay small (sign-in card, API client, tokens), not a design-system project.

## Sprint review (2026-12-03)

| Item | Result |
|---|---|
| Sprint goal met | Yes. A platform admin onboards a rental company and invites its first admin; the operator admin sets up locations, vehicles with photos and a daily rate, lists them, schedules maintenance and invites location-limited staff, all on Docker Compose |
| Demo | Run end to end against the real services from `main` at c5966d5: admin TOTP sign-in, operator created and invited, invitation accepted (and refused on reuse), two locations (bad time zone refused), vehicle (duplicate plate refused), three photos served as WebP with no EXIF or GPS left, listing refused without a cover and accepted with one, maintenance window (overlap refused, vehicle shows In maintenance), staff limited to Orchard sees only that vehicle and cannot create, another operator gets `404` on Demo Rentals' vehicle, a customer token gets `403` on the fleet API. 14 of 14 steps passed. The admin and fleet web apps were then used in the browser against the same backend at 375 and 1280 px, with no horizontal scroll |
| Delivered | Stories 19 to 23; the shared `@fleetos/auth` and `@fleetos/web-kit` packages; the Fleet service (operators, locations, categories, vehicles, photos per ADR-0022, listing, status, maintenance, audit); identity invitations and staff locations in tokens; the fleet and admin web apps; the Playwright smoke test in CI (8 tests); Docker images for all four services, built per architecture on native runners and published as `sha-<12>`; the release workflow, version in `/health` and the footers (ADR-0023); the Sprint 4 gates of ADR-0024 (PR-only `main`, dependency review, actionlint and zizmor, immutable releases, `v*` tags cannot move); platform admins kept out of the customer app and promoted admins losing the customer role (owner decisions). Tests: 385 backend (identity 169, gateway 76, fleet 76, notification 32, auth 19, kit 13) and 67 web |
| Changes requested by the owner | Release tags and environments plan (ADR-0023); trunk with environment folders rather than environment branches; a strict DevOps pipeline (ADR-0024); the two admin-role decisions |
| Not done | The operator's name is not shown in the fleet app's top bar; the release workflow has not run yet (first run is `v0.4.0-rc.1`); a stale fleet refresh cookie from an earlier user shows one `403` in the console before sign-in (harmless, the app falls back to the sign-in screen) |

## Retrospective

| Went well | Did not go well | One change for Sprint 5 |
|---|---|---|
| Contracts written into this document first let four builders work in parallel; the real-service demo caught three contract mismatches (photo key encoding, maintenance field names, pending invitations) before the review | Builders were cut off twice by usage limits and once by the Mac sleeping, which cost most of a day | Keep builders' work in small commits and ask for keep-awake before a long wave |
| The smoke test now runs on every pull request, and the first PR under the new rules went through all six checks | The first image publish failed: the ARM build crashed under emulation, and I had only built Intel images locally | Build every architecture the pipeline publishes before saying an image task is done |
| Owner decisions came fast and were built the same day | Two settings needed outside steps nobody had planned (the dependency graph was off; GitHub will not let Actions skip a tag rule on a personal repository) | Check each GitHub setting a gate depends on before writing the gate into an ADR |

