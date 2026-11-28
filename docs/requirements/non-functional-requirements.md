# Non-Functional Requirements

| | |
|---|---|
| Status | Draft v0.1, awaiting owner review (Sprint 1) |
| Last updated | 2026-11-28 |
| Related | [Functional requirements](functional-requirements.md) · [Constraints](constraints-and-assumptions.md) · [Success metrics](success-metrics.md) · [Risk register](risk-register.md) |

## 0. Ground rules

- Every target here is a **design target**. None is achieved until a test records it. Results go in `docs/testing/` with date, environment, tool version, configuration and raw output.
- A target without a measurement boundary is meaningless ("300 ms" from where to where?). Each performance target states exactly what is timed.
- Performance and capacity targets are tested in the **staging** environment; availability SLOs are measured in **production** (see [environments](../engineering/environments.md)). The local Docker Compose setup on a MacBook Air is for correctness, not for performance claims; local load-test numbers are labelled as such.

## 1. Measurement boundaries

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant G as API Gateway
    participant B as Booking Service
    participant F as Fleet Service
    participant P as Payment Service
    participant X as Payment Provider
    C->>G: POST /v1/bookings
    Note over G: T0 request received by gateway
    G->>B: forward
    B->>F: vehicle details (or local copy)
    B->>B: availability check + hold (DB transaction)
    B-->>G: 201 PENDING_PAYMENT
    Note over G: T1 response sent by gateway
    Note over G,B: Booking creation latency = T1 - T0
    C->>G: POST /v1/payments
    G->>P: forward
    P->>X: create charge
    Note over P,X: Provider time measured separately, excluded from internal latency
    X-->>P: accepted
    P-->>G: 202 PROCESSING
```

| Term | Measured from | Measured to | Includes | Excludes |
|---|---|---|---|---|
| API latency | Gateway receives the request | Gateway sends the last byte of the response | Gateway, downstream services, databases, caches | Client network, browser rendering |
| Booking creation latency | Gateway receives `POST /v1/bookings` | Gateway returns `201` with `PENDING_PAYMENT` | Validation, vehicle lookup, availability check, hold transaction | Payment |
| Payment initiation latency (internal) | Payment service receives the request | Payment service responds | FleetOS processing and database | Time inside the payment provider, recorded as `provider_latency_seconds` |
| Confirmation latency | Payment service receives the provider's success webhook | Booking is `CONFIRMED` in the booking database | Webhook handling, outbox relay, broker, booking consumer | Provider processing before the webhook |
| Notification latency | Triggering event is committed to the outbox | Email accepted by the email provider (Mailpit locally) | Relay, broker, notification consumer, template rendering | Recipient mail servers |
| Availability | Gateway, per critical endpoint group | Rolling 30 days | Good events = responses with status below 500 (4xx, including 429, are the system working as intended) | Health-check and synthetic monitoring traffic |

## 2. Performance (NFR-PERF)

| ID | Requirement | Target | How verified | Sprint |
|---|---|---|---|---|
| NFR-PERF-001 | Standard API latency (reads, profile, fleet management) | p95 < 300 ms, p99 < 800 ms | k6 load test at NFR-CAP-001 load | 11 |
| NFR-PERF-002 | Search latency | p95 < 300 ms for any filter combination on the reference data set (NFR-CAP-002) | k6 + query plans reviewed | 5 (local check), 11 |
| NFR-PERF-003 | Booking creation latency | p95 < 500 ms, including under contention for the same vehicle | k6 + concurrency test | 6 (local), 11 |
| NFR-PERF-004 | Payment initiation latency (internal) | p95 < 300 ms | k6 with simulated provider | 11 |
| NFR-PERF-005 | Confirmation latency | p95 < 5 s, p99 < 15 s | Trace timing, event timestamps | 7 (local), 11 |
| NFR-PERF-006 | Notification latency | p95 < 2 minutes | Event and send timestamps | 7, 11 |
| NFR-PERF-007 | Customer web performance | Largest Contentful Paint < 2.5 s at p75 on a mid-range phone profile; initial JavaScript < 200 KB gzipped | Lighthouse CI | 8 |

## 3. Capacity and scalability (NFR-CAP)

| ID | Requirement | Target |
|---|---|---|
| NFR-CAP-001 | Simulated concurrency | 1,000 concurrent virtual users. Each waits 5 to 15 seconds between actions. Mix: 70% search and browse, 20% details and quote, 8% create booking and pay, 2% cancel. This gives roughly 100 requests per second steady and is tested with a 3× spike (about 300 requests per second). |
| NFR-CAP-002 | Reference data set (design assumption) | 25 operators, 100 locations, 3,000 vehicles, 50,000 customers, 500,000 historical bookings, 30,000 future bookings. Seeded for load tests. |
| NFR-CAP-003 | Horizontal scaling | All services are stateless: no in-memory session state, no sticky sessions, any replica can serve any request. Scheduled jobs are safe with several replicas running (leader election or row locking). |
| NFR-CAP-004 | Contention | 100 simultaneous requests for the same vehicle and overlapping period produce exactly one hold and 99 clean "not available" responses, with no deadlocks surfacing to users. |
| NFR-CAP-005 | Capacity documentation | Bottlenecks, connection-pool sizing and scaling limits are documented from load-test evidence (Sprint 11). |

## 4. Availability and resilience (NFR-AVL)

| ID | Requirement | Target |
|---|---|---|
| NFR-AVL-001 | Availability of critical journeys (sign-in, search, vehicle details, booking, payment) | Target 99.9% per rolling 30 days, measured at the gateway. Evidence is reported only for periods actually measured (staging over a stated window, production while it runs), and each report states its window. Error budget: 43.2 minutes of full outage equivalent per 30 days. Planned maintenance counts against the budget. |
| NFR-AVL-002 | Availability of non-critical functions (notifications, analytics, admin) | 99.5% per rolling 30 days |
| NFR-AVL-003 | Health endpoints | Every service exposes liveness (process alive) and readiness (can serve: database reachable, migrations applied) separately. |
| NFR-AVL-004 | Graceful shutdown | On SIGTERM a service stops accepting new requests, finishes in-flight ones within 30 seconds, commits consumer offsets and closes connections. |
| NFR-AVL-005 | Zero-downtime deployment | A rolling deployment under 50 requests per second of synthetic load produces zero 5xx responses. Database migrations are backward compatible with the previous release (expand, migrate, contract). |
| NFR-AVL-006 | Graceful degradation | Behaviour when a dependency fails is defined in section 9 and tested. |

## 5. Reliability and consistency (NFR-REL, NFR-CON)

| ID | Requirement | Target |
|---|---|---|
| NFR-CON-001 | No double bookings | Overlapping blocking bookings for one vehicle are impossible, enforced by a database constraint. Verified by a concurrency test in CI and a nightly integrity query that must return zero rows. |
| NFR-CON-002 | Money invariants | Charge equals quote total; refunds never exceed the charge; every successful payment is settled (confirmed, or cancelled with exactly the refund its policy or decision set) within 15 minutes; no booking keeps more than one successful charge for more than 15 minutes. |
| NFR-CON-003 | Search freshness | Search may read copies of fleet data that lag the source; p95 lag < 5 seconds. The hold transaction always checks the authoritative data. |
| NFR-CON-004 | Read your own writes | After creating or cancelling, the customer's next read of that booking shows the new state. After paying, it shows `PENDING_PAYMENT` with "confirming" until the booking is `CONFIRMED` (asynchronous, NFR-PERF-005). |
| NFR-REL-001 | Event delivery | Events are published at least once through a transactional outbox. Consumers are idempotent, so each event takes effect once. |
| NFR-REL-002 | No lost work on restart | Killing any service at any moment loses no committed state and no event. In-progress sagas resume after restart. |
| NFR-REL-003 | Retries | Retries use exponential backoff with jitter and a cap (for example 1 s, 2 s, 4 s, 8 s, 16 s). Only safe operations are retried. After the last attempt the message goes to a dead-letter queue and an alert fires. |
| NFR-REL-004 | Timeouts | Every network call has a timeout. No request waits on another service without one. |
| NFR-REL-005 | Circuit breakers | Synchronous calls to other services and to the payment provider sit behind circuit breakers with a defined fallback. |
| NFR-REL-006 | Bounded synchronous chains | A user request crosses at most two synchronous service hops after the gateway. Anything longer becomes asynchronous. Exception: the assistant service's tool calls go back through the gateway; each is bounded by a timeout, with at most 8 tool calls per user message. |

## 6. Security (NFR-SEC)

Target: **OWASP ASVS 5.0 Level 2** for all services, and the **OWASP API Security Top 10** addressed per endpoint. A STRIDE threat model is written in Sprint 2 and kept current.

### NFR-SEC-001 Password hashing with Argon2id (mandatory)

Passwords are **hashed**, never encrypted. Encryption can be reversed by anyone with the key; a hash cannot be reversed, so a stolen database does not reveal passwords directly. An attacker can still guess passwords and hash each guess, so the hash must be slow and expensive to compute in bulk.

**Argon2id** is used because:
- It won the Password Hashing Competition and is the first choice in the OWASP Password Storage Cheat Sheet.
- It is *memory-hard*: each guess needs a block of memory, which makes GPU and ASIC cracking far more expensive than with CPU-only hashes.
- The `id` variant combines resistance to side-channel attacks (Argon2i) and to GPU cracking (Argon2d).

| Alternative | Why not chosen |
|---|---|
| bcrypt | Not memory-hard; only the first 72 bytes of a password count |
| scrypt | Memory-hard and acceptable, but Argon2id is the current recommendation and easier to tune |
| PBKDF2 | Needs a very high iteration count and is cheap on GPUs; used mainly where FIPS compliance is required |
| SHA-256 with salt | Far too fast; billions of guesses per second on a GPU |

**Requirements**
1. Parameters start at the OWASP minimum: memory 19 MiB (19,456 KiB), 2 iterations, parallelism 1, 16-byte random salt per password, 32-byte output.
2. In Sprint 3 the parameters are benchmarked on the target container size and raised as far as a login latency budget allows (hashing under 250 ms on one core). The chosen values and benchmark are recorded in an ADR.
3. The hash is stored in the standard PHC string format (`$argon2id$v=19$m=...,t=...,p=...$salt$hash`) so the parameters travel with each hash. When parameters are raised, a user's hash is upgraded transparently at their next successful sign-in.
4. Hashing runs on a bounded worker pool with a queue limit. Memory-hard hashing is a deliberate cost, so unbounded concurrent logins could exhaust memory; the limit turns an attack into rate-limited rejections instead of an outage.
5. Optional pepper: a secret key, kept in the secrets manager and not in the database, mixed into every hash (*Should*, decided in Sprint 3).
6. Password comparison uses the library's constant-time verify; plain passwords are never logged, stored or returned.
7. Reset tokens, verification tokens and refresh tokens are random 256-bit values stored as SHA-256 hashes. A fast hash is correct here because these tokens are long and random, not guessable like passwords.

### Other security requirements

| ID | Requirement |
|---|---|
| NFR-SEC-002 | Access tokens are JWTs valid for 15 minutes, signed with an asymmetric key so services can verify them with the public key without calling Identity. Algorithm and key rotation are decided in Sprint 2. Claims are minimal: subject, roles, operator, session ID, expiry. |
| NFR-SEC-003 | Refresh tokens are opaque random values, stored hashed, valid for at most 30 days (7 days idle), rotated on every use with reuse detection (FR-IAM-004). In browsers they live in an `HttpOnly`, `Secure`, `SameSite=Strict` cookie scoped to the refresh endpoint. Access tokens are kept in memory, never in `localStorage`. A rotated refresh token is still accepted for 10 seconds and returns the same new token, so two tabs refreshing at once do not trigger reuse detection. Each app uses its own cookie name and path. |
| NFR-SEC-004 | Rate limits on authentication endpoints (per account and per IP), registration, password reset, booking creation and payment initiation, plus a general per-user and per-IP limit at the gateway. Numbers are set in Sprint 3 and tuned from load tests. |
| NFR-SEC-005 | Object-level authorisation on every request: a user can only read or change records they own or their operator owns. Each endpoint has an automated test that another customer and another operator are refused. |
| NFR-SEC-006 | Input validated at the gateway (shape, size) and in each service (business rules). All database access uses parameterised queries. Request bodies limited to 1 MB except photo upload. |
| NFR-SEC-007 | TLS 1.2 or later on every public endpoint (Let's Encrypt certificates through cert-manager). Inside the cluster traffic stays on DigitalOcean's private network; whether to add in-cluster encryption (Cilium WireGuard or a service mesh) is decided in the Sprint 10 ADR. |
| NFR-SEC-008 | No secrets in the repository, images or logs. Local secrets in git-ignored `.env` files with committed `.env.example`; cloud secrets encrypted in Git with Sealed Secrets (or SOPS) and decrypted only inside the cluster; CI secrets in GitHub environment secrets. Secret scanning runs in CI. |
| NFR-SEC-009 | Data encrypted at rest in the managed database, volumes, Spaces and backups (provider-managed; confirmed against DigitalOcean's documentation in the Sprint 2 ADR). |
| NFR-SEC-010 | Card data never enters FleetOS. Card entry happens in the provider's hosted fields or page, keeping FleetOS out of most PCI DSS scope. |
| NFR-SEC-011 | Audit log: append-only record of authentication events, role changes, admin actions, operator writes, refunds and suspensions, with actor, action, resource, reason, the fields that changed with before and after values, IP and correlation ID. People are recorded by pseudonymous IDs and personal data values are not copied into audit rows (only which personal fields changed), so anonymising an account never requires editing the log. Financial entries (payments, refunds) are kept 7 years, others 1 year. Application database users cannot update or delete audit rows. |
| NFR-SEC-012 | Dependency scanning and container scanning in CI; a critical vulnerability with a fix available fails the build. |
| NFR-SEC-013 | Security headers (CSP, HSTS, X-Content-Type-Options, frame-ancestors) and a CORS allow-list of the three frontends only. |
| NFR-SEC-014 | Webhook replay protection: signature, timestamp tolerance and provider event ID de-duplication (FR-PAY-004). |
| NFR-SEC-015 | Logs never contain passwords, tokens, full card data or full email addresses (masked). |
| NFR-SEC-016 | Services run as non-root users in minimal images; Kubernetes network policies (default deny per namespace) allow only required traffic; only the gateway and the frontends are reachable from outside. |

## 7. Privacy and data (NFR-PRIV)

| ID | Requirement |
|---|---|
| NFR-PRIV-001 | Data minimisation: only data needed for a function is collected. No licence images, no date of birth (only an age declaration). |
| NFR-PRIV-002 | A personal data inventory lists each field, its owning service, purpose and retention (Sprint 2). |
| NFR-PRIV-003 | Account deletion anonymises personal data across services through an event (RULE-40). Events carry user IDs, not names, emails or phone numbers; the Notification service looks up contact details from Identity when it sends, so deleting personal data never requires rewriting the event log. |
| NFR-PRIV-004 | Operators see only the customer data needed to hand over a car (name, phone, booking). |
| NFR-PRIV-005 | The design follows the principles of data protection laws such as GDPR and Singapore's PDPA. This is design intent, not a compliance claim. |

## 8. Observability, maintainability, delivery

| ID | Requirement |
|---|---|
| NFR-OBS-001 | Structured JSON logs with timestamp, level, service, correlation ID, trace ID and causation ID where relevant. |
| NFR-OBS-002 | RED metrics (rate, errors, duration) per endpoint and per consumer; business metrics (bookings, payment outcomes, refunds); infrastructure metrics. |
| NFR-OBS-003 | Distributed traces across HTTP calls and events, so one booking's saga is one trace or linked traces. |
| NFR-OBS-004 | SLOs with burn-rate alerts; dashboards listed in the brief, section 14 (Sprint 11). |
| NFR-OBS-005 | From Sprint 3, every service has structured logs, correlation IDs, health endpoints and basic metrics. The full stack arrives in Sprint 11, but the basics are part of the Definition of Done from the start. |
| NFR-MNT-001 | TypeScript strict mode; no `any`; lint and format checks in CI. |
| NFR-MNT-002 | Each service is split into domain, application, infrastructure and API layers. Domain code does not import framework or database code. |
| NFR-MNT-003 | Test coverage: booking and payment state machines and pricing at 90% branch coverage or more; other code is tested by behaviour, not by a coverage number. |
| NFR-MNT-004 | No shared business logic between services. Shared packages hold only contracts (event and API schemas) and tooling. |
| NFR-DEP-001 | Each service builds, tests and deploys on its own. Images are tagged with the git commit SHA and deployed by digest. |
| NFR-DEP-002 | Rollback to the previous release within 10 minutes. |
| NFR-DEP-003 | Each service owns its database migrations, which run as a separate step before the new version starts. |
| NFR-PORT-001 | Container images build for `linux/arm64` (local Apple Silicon) and `linux/amd64` (cloud). |
| NFR-PORT-002 | Local resource budget: `core` profile under 4 GB RAM, `full` profile under 8 GB, within OrbStack on a MacBook Air M3. Measured and recorded in Sprint 2. |
| NFR-USE-001 | WCAG 2.2 Level AA for all three frontends; keyboard navigation and screen-reader labels; checked with automated tools and a manual pass. |
| NFR-USE-002 | Responsive at 375 px, 768 px and 1280 px with no horizontal scrolling. Customer flows are designed phone-first. |
| NFR-USE-003 | Latest two versions of Chrome, Safari, Firefox and Edge. |
| NFR-USE-004 | Every screen has loading, empty and error states; error messages say what happened and what to do next. |
| NFR-COST-001 | Budget alert on the DigitalOcean account; staging scaled down when idle; actual monthly cost recorded each sprint from Sprint 3 against the estimate in [environments](../engineering/environments.md#12-cost-estimate). AI assistant spend capped at $25 per month (NFR-AI-005). |

## 9. Mandatory failure scenarios

Each scenario has an expected behaviour and an automated or scripted test. Results are recorded, pass or fail.

| # | Scenario | Expected behaviour | Test type | Sprint |
|---|---|---|---|---|
| F-01 | 100 users book the same vehicle for overlapping dates at the same moment | Exactly 1 hold, 99 "not available" responses, no 5xx, integrity query returns zero overlaps | Concurrency test in CI | 6 |
| F-02 | Payment provider sends the same webhook twice, or two webhooks concurrently | One state change, one event, one charge | Integration | 7 |
| F-03 | Broker (Redpanda) unavailable | Bookings and payments still succeed; events wait in the outbox and publish on recovery; confirmation is delayed, not lost | Resilience | 7, 11 |
| F-04 | Redis unavailable | Search and booking still work (slower, served from PostgreSQL); rate limiting falls back to per-instance limits; no wrong answers | Resilience | 5, 11 |
| F-05 | PostgreSQL unavailable for one service | That service's readiness fails and it returns 503 quickly; other services keep working where they can; no data corruption; recovery is automatic when the database returns | Resilience | 11 |
| F-06 | Payment provider times out | Payment stays `PROCESSING`; status is polled; customer sees a clear pending message; the outcome is applied when known, including after the hold expires (RULE-08) | Integration | 7 |
| F-07 | Notification service down | Bookings and payments unaffected; emails sent after recovery; none duplicated | Resilience | 7, 11 |
| F-08 | Booking service restarts mid-saga | No lost events; saga continues; holds expire correctly; no double confirmation | Resilience | 7, 11 |
| F-09 | Payment succeeds after the hold expired | Confirmed if the car is still free; otherwise full refund and email | Integration | 7 |
| F-10 | Fleet service down | Search and booking use Booking's local copy of vehicle data; fleet editing unavailable with a clear message | Resilience | 11 |
| F-11 | AI provider unavailable or assistant spend cap reached | Assistant panel shows it is unavailable; every other feature works normally ([AI assistant](ai-assistant.md)) | Resilience | 11 |

## 10. Disaster recovery (NFR-DR)

| ID | Requirement | Target |
|---|---|---|
| NFR-DR-001 | Recovery Time Objective (cloud) | 30 minutes from declared incident to restored service |
| NFR-DR-002 | Recovery Point Objective (cloud) | At most 5 minutes of committed data lost, using point-in-time restore of each database |
| NFR-DR-003 | Restore drill | A full restore into a fresh environment is performed and timed; result recorded (Sprint 12) |
| NFR-DR-004 | Events after restore | Because events are written to each service's outbox in its own database, a database restore and the event stream are reconciled by the reconciliation jobs; the DR runbook explains the steps |
| NFR-DR-005 | Local development | No DR target. Local volumes can be reset at any time. |
