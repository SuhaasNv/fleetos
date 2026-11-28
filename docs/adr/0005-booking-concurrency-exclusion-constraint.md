# 0005. Prevent double bookings with a PostgreSQL exclusion constraint

| | |
|---|---|
| Status | Accepted (gate G2, 2026-11-28) |
| Date | 2026-11-28 |
| Requirements | FR-BKG-004, FR-BKG-005, FR-FLT-015, RULE-07, RULE-10, RULE-33, NFR-CON-001, NFR-CAP-004, F-01 |

## Context

A hundred customers may try to book the same car for overlapping dates at the same moment (F-01). Exactly one may win. Maintenance windows block the same calendar. An expired hold must never block anyone, even before the expiry job runs (RULE-10).

## Problem

How does the Booking service guarantee that no two blocks overlap for one vehicle, under any concurrency, while answering the losers quickly and cleanly?

## Decision

**All calendar blocks live in one table with an exclusion constraint, and each hold is created in one short transaction that first serialises on the vehicle.**

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE calendar_block (
  id            uuid PRIMARY KEY,
  vehicle_id    uuid NOT NULL,
  kind          text NOT NULL CHECK (kind IN ('booking', 'maintenance')),
  booking_id    uuid,
  maintenance_id uuid,
  period        tstzrange NOT NULL,        -- [pickup, return + turnaround buffer)
  active        boolean NOT NULL DEFAULT true,
  EXCLUDE USING gist (vehicle_id WITH =, period WITH &&) WHERE (active)
);
```

The hold transaction (READ COMMITTED):

1. `SELECT ... FROM vehicle_copy WHERE id = $vehicle FOR UPDATE` — serialises requests for this one vehicle, so the steps below never race each other (other vehicles are unaffected).
2. Check the vehicle copy: operational status `ACTIVE`, listed, operator and location active.
3. Expire stale holds: mark overlapping `PENDING_PAYMENT` bookings whose `hold_expires_at <= now()` as `EXPIRED` and set their blocks `active = false` (RULE-10).
4. Insert the booking and its calendar block with `period = tstzrange(pickup, return + buffer, '[)')`.
5. Commit. If the insert hits the constraint (SQLSTATE `23P01`), the request returns `VEHICLE_NOT_AVAILABLE` with no 5xx.

Releasing a block (expiry, cancellation, completion) sets `active = false`, so history is kept and the constraint ignores it. Maintenance windows from Fleet go through the same table and the same constraint (RULE-33).

## Alternatives considered

| Option | Why not |
|---|---|
| Check in application code, then insert | Two requests can both pass the check before either inserts: the classic race. This is how double bookings happen |
| `SERIALIZABLE` isolation only | Correct, but conflicts surface as retryable serialization failures under contention, which turns F-01 into many retries; the constraint gives a precise, immediate answer |
| Redis or distributed lock | Locks expire, nodes fail, and Redis is not the source of truth (brief section 3); a lock can only ever be a performance aid |
| Optimistic version column on the vehicle | Works for "one booking at a time per vehicle" but not for many non-overlapping bookings; would need extra logic to compare ranges |
| Row lock without a constraint | Correct only if every code path takes the lock; the constraint protects against the path someone forgets |

## Consequences

- Correctness rests on the database: even a buggy code path cannot create an overlap (NFR-CON-001).
- The per-vehicle row lock keeps contention local to one car; 99 losers wait milliseconds, then get a clean "not available".
- The nightly integrity query (NFR-CON-001) becomes a check that the constraint exists and is valid, plus a scan for overlaps that should be impossible.
- The ORM must allow raw SQL for the range type and constraint (ORM ADR).

## Trade-offs

Requires PostgreSQL-specific features (range types, GiST, `btree_gist`), which ties Booking to PostgreSQL. Accepted: this guarantee is the product's first promise (OBJ-1).
