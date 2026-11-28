# 0006. Transactional outbox and idempotent consumers

| | |
|---|---|
| Status | Accepted (gate G2, 2026-11-28) |
| Date | 2026-11-28 |
| Requirements | NFR-REL-001, NFR-REL-002, NFR-REL-003, FR-PAY-006, FR-NTF-011, F-03, F-08, R-05 |

## Context

Services change their own database and must tell others what happened. A payment that succeeds must reach Booking even if the broker is down at that moment (F-03) or the service restarts right after (F-08).

## Problem

**The dual-write problem**: writing to the database and publishing to the broker are two separate operations. If the database commit succeeds and the publish fails, the event is lost. If the publish succeeds and the commit fails, others react to something that never happened. No retry loop fixes this, because the process can die between the two.

## Decision

**Transactional outbox for every publishing service; inbox (processed-event table) for every consumer.**

Producer side:
1. In the same database transaction as the state change, insert the event into an `outbox` table (event ID, type, version, aggregate ID, payload, correlation and causation IDs, created time).
2. A relay inside the service polls unpublished rows with `SELECT ... FOR UPDATE SKIP LOCKED` (safe with several replicas), publishes them to Redpanda with the aggregate ID as the partition key (keeps one aggregate's events in order), and marks them published.
3. Published rows are deleted after 7 days.

Consumer side:
1. Each consumer records the event ID in an `inbox` table **in the same transaction** as the side effect it causes. An event whose ID is already present is acknowledged and skipped.
2. Failures are retried with exponential backoff and jitter; after the last attempt the event goes to a dead-letter topic and an alert fires (NFR-REL-003).
3. Consumers tolerate unknown fields and handle out-of-order delivery by checking state (a `PaymentSucceeded` for an already confirmed booking is a no-op).

Delivery is **at least once**; with the inbox, the *effect* happens once.

## Alternatives considered

| Option | Why not |
|---|---|
| Publish directly after commit | Loses events on crash or broker outage (the dual-write problem) |
| Change data capture (Debezium reading the WAL) | Also solves dual writes without polling, but adds Kafka Connect and Debezium containers and WAL configuration on managed PostgreSQL; heavy for a laptop and for one person. Worth revisiting if polling load becomes an issue |
| Distributed transactions (two-phase commit) | Not supported by Redpanda; couples availability of database and broker |
| PostgreSQL LISTEN/NOTIFY as the bus | Loses messages when no listener is connected; not durable |

## Consequences

- Events are never lost once the state change commits; a broker outage only delays them (F-03).
- Outbox lag (age of the oldest unpublished row) is a key metric and alert (FR-ADM-044).
- Every consumer must be written idempotently; this is in the Definition of Done for any consumer story.

## Trade-offs

Polling adds a little database load and up to about a second of latency; accepted against the much heavier CDC setup. Duplicate deliveries are expected and handled, not prevented.
