# Containers (C4 Level 2)

| | |
|---|---|
| Status | Draft v0.1 (Sprint 2) |
| Last updated | 2026-11-28 |
| Related | [System context](01-system-context.md) · [Service boundaries](03-service-boundaries.md) · [Environments](../engineering/environments.md) · [ADRs](../adr/README.md) |

A *container* in C4 is anything that runs on its own or stores data: a web app, a service, a database, a broker. This diagram shows every container in FleetOS and how they talk.

## Diagram

```mermaid
flowchart LR
    subgraph Clients
        CW[Customer web<br/>React SPA]
        FD[Fleet dashboard<br/>React SPA]
        AD[Admin dashboard<br/>React SPA]
    end

    GW[API gateway<br/>NestJS]

    subgraph Services
        ID[Identity service<br/>NestJS]
        FL[Fleet service<br/>NestJS]
        BK[Booking service<br/>NestJS]
        PY[Payment service<br/>NestJS]
        NT[Notification service<br/>NestJS]
        AS[Assistant service<br/>NestJS]
    end

    subgraph Data
        IDB[(identity_db)]
        FDB[(fleet_db)]
        BDB[(booking_db)]
        PDB[(payment_db)]
        NDB[(notification_db)]
        ADB[(assistant_db)]
        RD[(Redis)]
        RP{{Redpanda<br/>event broker}}
    end

    CW & FD & AD -->|HTTPS JSON /v1| GW
    GW -->|HTTP| ID & FL & BK & PY & AS
    FL -->|HTTP: create or remove maintenance block| BK
    AS -->|HTTP via gateway with user's token| GW

    ID --- IDB
    FL --- FDB
    BK --- BDB
    PY --- PDB
    NT --- NDB
    AS --- ADB
    GW --- RD
    BK --- RD

    ID & FL & BK & PY -->|outbox relay publishes| RP
    RP -->|consume| BK & PY & NT & ID
```

Solid HTTP arrows are synchronous requests; arrows through Redpanda are asynchronous events. Each database is a separate PostgreSQL database with its own credentials; locally they share one PostgreSQL container (C-07), in production each service's database lives on the managed PostgreSQL cluster with separate users.

## Containers

| Container | Technology | Responsibility | Owns data | Talks to |
|---|---|---|---|---|
| Customer web | React 19, Vite, TypeScript, Tailwind, TanStack Query | Search, details, checkout, my bookings, assistant panel | None (access token in memory only) | Gateway |
| Fleet dashboard | Same stack | Operator admin and staff screens | None | Gateway |
| Admin dashboard | Same stack, own origin | Platform administration | None | Gateway (`/v1/admin`, admin token audience) |
| API gateway | NestJS | Routing, JWT check, session revocation check (admin and operator), rate limiting, request validation, correlation IDs, error format, CORS, API versioning. **No business logic** | Rate-limit counters and revocation list in Redis | All services over HTTP |
| Identity service | NestJS | Accounts, Argon2id hashing, tokens and refresh rotation, MFA, roles and permission groups, staff invitations, central audit log store | `identity_db` | Notification (direct call for verification and reset email in Sprint 3; events from Sprint 7); consumes audit events |
| Fleet service | NestJS | Operators, locations, vehicles, categories, photos, rates, operational status, maintenance details | `fleet_db`, photos in Spaces | Booking (synchronous: maintenance blocks); publishes fleet events |
| Booking service | NestJS | Availability, search, pricing and quotes, holds, booking lifecycle, saga orchestration, reviews, booking timeline, operator analytics | `booking_db` (including its copy of vehicle data and all calendar blocks), cache in Redis | Consumes fleet and payment events; publishes booking events |
| Payment service | NestJS | Payments, attempts, provider adapter and simulator, webhooks, refunds, reconciliation | `payment_db` | Payment provider; consumes booking events; publishes payment events |
| Notification service | NestJS | Email templates and sending, deduplication, retries, notification log | `notification_db` | Email provider; Identity (contact lookup); consumes events |
| Assistant service | NestJS | Conversations, tool calls to FleetOS APIs, feedback, spend cap | `assistant_db` | Claude API; gateway with the user's token |
| Redis | Redis (Valkey-compatible) | Gateway rate limits and revocation list; search cache in Booking. Never the source of truth | | |
| Redpanda | Kafka-compatible broker | Domain events between services | Topics per event family | |

## Rules that keep the containers independent

1. **One database per service**, reachable only with that service's credentials. No service reads another's tables (C-06).
2. **Synchronous calls only where an answer is needed now**, and at most two hops after the gateway (NFR-REL-006). The full list of allowed synchronous calls is in [service boundaries](03-service-boundaries.md#4-communication-rules).
3. **Events for facts others react to**, published through each service's transactional outbox (ADR-0006), consumed idempotently.
4. **Every service is stateless** apart from its database; any replica can serve any request (NFR-CAP-003).
5. **The gateway holds no business rules.** It checks *who* is calling; the services decide *whether* they may do it (resource-level authorisation lives in the owning service).
