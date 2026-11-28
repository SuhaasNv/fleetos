# 0004. PostgreSQL, one database per service

| | |
|---|---|
| Status | Accepted (gate G2, 2026-11-28) |
| Date | 2026-11-28 |
| Requirements | C-06, C-07, NFR-CON-001, NFR-DR-001, NFR-DR-002 |

## Context

Bookings, payments and refunds need strong transactional guarantees. The brief asks for PostgreSQL, one database per service, no cross-service queries, one PostgreSQL container locally and independently managed databases in the cloud. Production runs on DigitalOcean Managed PostgreSQL (environments v0.4).

## Problem

Which database, and how is data separated so that services stay independent while the hardest invariants (no double bookings, no over-refunds) are enforced by the database itself?

## Decision

- **PostgreSQL** for every service.
- **One database per service, with its own user**; the user has rights only on its own database. Locally: one container, six databases. Dev and staging: one in-cluster PostgreSQL instance per environment, six databases. Production: DigitalOcean Managed PostgreSQL, six databases, six users.
- **Migrations per service**, owned and run by that service before its new version starts (NFR-DEP-003), always expand and contract.
- Invariants that matter are **database constraints**, not only code: exclusion constraint for calendar blocks (ADR-0005), unique idempotency keys, check constraints for money (refund total never above the charge).

## Alternatives considered

| Option | Why not |
|---|---|
| Shared database with a schema per service | Easier joins, but the joins are exactly what breaks independence; credentials can still be separated, but the temptation and the coupling remain |
| A separate PostgreSQL server per service in production | Strongest isolation, but six managed clusters cost about six times as much; separate databases and users on one managed cluster give enough isolation for this project |
| MongoDB or another document store | No exclusion constraints or range types; weaker multi-row transactions for money |
| Event sourcing | Rebuilds state from events; powerful for audit, but adds complexity the requirements do not need (brief section 8 warns against it as decoration) |

## Consequences

- A service's tables can change without coordinating with others.
- Cross-service reads use events and local copies (Booking's vehicle copy) or the listed synchronous calls.
- One managed cluster is a shared failure point for all services in production; accepted and covered by the restore drill (NFR-DR-003).

## Trade-offs

No SQL joins across contexts; reporting across services needs projections. In return each service owns its data and its invariants outright.
