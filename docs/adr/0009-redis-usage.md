# 0009. Redis only for speed and coordination, never for truth

| | |
|---|---|
| Status | Accepted (gate G2, 2026-11-28) |
| Date | 2026-11-28 |
| Requirements | Brief section 3 (Booking), FR-IAM-011, FR-IAM-013, NFR-SEC-004, NFR-PERF-002, F-04 |

## Context

The brief suggests Redis "where beneficial" while PostgreSQL remains the authority for bookings and availability. Failure scenario F-04 requires FleetOS to keep working, correctly, when Redis is down.

## Problem

Where does Redis earn its place, and how do we make sure losing it never produces a wrong answer?

## Decision

Redis (Valkey-compatible) is used for exactly four things:

| Use | Owner | If Redis is down |
|---|---|---|
| Rate-limit counters (sign-in throttling, booking and payment limits, general API limits) | Gateway, Identity | Fall back to per-instance in-memory limits (slightly looser across replicas) |
| Revoked session IDs for admin and operator APIs | Gateway | Admin and operator APIs refuse requests (fail closed, FR-IAM-013); customer APIs continue |
| Search result cache (vehicle copy plus availability for a location and date range), 30-second TTL, invalidated by block changes | Booking | Search reads PostgreSQL directly; slower, still correct |
| Idempotency response cache for retried requests | Gateway | The services' own database idempotency keys still prevent duplicates; the retry just takes the normal path |

Redis is **never** used to decide availability, hold a booking or count money. Every value can be thrown away.

## Alternatives considered

| Option | Why not |
|---|---|
| No Redis at all | Rate limiting across replicas and fast revocation need a shared store; PostgreSQL could do it but adds hot-row writes to the busiest databases |
| Redis locks for bookings | Rejected in ADR-0005: locks expire and nodes fail; PostgreSQL is the authority |
| Redis as the primary store for holds (TTL keys) | Elegant expiry, but loses holds on a restart and splits the source of truth |

## Consequences

- F-04 has a defined, testable behaviour for every use.
- Production can use the in-cluster Redis or DigitalOcean's managed Valkey; nothing depends on Redis persistence.

## Trade-offs

Cache invalidation adds code in Booking; the short TTL limits the damage of a missed invalidation, and the hold transaction always rechecks the database (FR-AVL-002).
