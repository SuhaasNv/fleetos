# 0019. Read models for admin views, analytics and audit without extra services

| | |
|---|---|
| Status | Accepted (gate G2, 2026-11-28) |
| Date | 2026-11-28 |
| Requirements | FR-ADM-007, FR-ADM-010, FR-ADM-026, FR-OPS-005, FR-OPS-006, FR-REV-001 to 004, NFR-REL-006, NFR-ADM-UX-008 |

## Context

Several screens need data from more than one service: the admin booking timeline (booking, payment, notification), the audit log (every service), global search (every service), operator analytics and vehicle ratings. Joining service APIs at request time would be slow and break the two-hop rule.

## Problem

Where do cross-service views live, without adding services or letting services read each other's databases?

## Decision

| View | Lives in | Built from |
|---|---|---|
| Booking timeline | Booking (`booking_timeline` table) | Booking's own state changes plus `Payment*`, `Refund*` and `Notification*` events |
| Operator analytics and utilisation | Booking (`daily_vehicle_stats` table, rebuilt nightly and updated by events) | Booking state, calendar blocks, vehicle copy |
| Reviews and ratings | Booking (owner of reviews) | Its own data |
| Central audit log | Identity (`audit_record` table) | `AuditRecorded` events from every service |
| Global admin search | The admin dashboard, calling each service's `/v1/admin/search` in parallel | Each service's own data |

Projections are idempotent (inbox per event), can be rebuilt by replaying topics, and show their staleness (time of the last event applied) on the admin screens.

## Alternatives considered

| Option | Why not |
|---|---|
| A separate admin or reporting service | Clean separation, but one more deployable and database with no requirement that needs it yet |
| Request-time composition in the gateway | Business logic in the gateway; slow chains of calls |
| A data warehouse or OpenSearch | Powerful; overkill for the reference data set. Revisit if search or reports become slow (A-08) |

## Consequences

- Booking carries extra read models; its code keeps them in a separate module from the booking aggregate.
- Admin screens may lag the source by seconds; staleness is shown, never hidden.

## Trade-offs

Placing projections in existing services keeps the service count down at the cost of slightly broader responsibilities for Booking and Identity.
