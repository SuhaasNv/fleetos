# Sequence Diagrams: the Five Critical Flows

| | |
|---|---|
| Status | Draft v0.1 (Sprint 2) |
| Last updated | 2026-11-28 |
| Related | [Business workflows](../requirements/business-workflows.md) · [Events](05-events.md) · [ADR-0005](../adr/0005-booking-concurrency-exclusion-constraint.md) · [ADR-0006](../adr/0006-transactional-outbox-and-idempotent-consumers.md) · [ADR-0007](../adr/0007-booking-payment-saga-orchestration.md) |

The business workflows say *what* happens; these diagrams say *which container does what, in what order*, so they can be checked against code and tests. "Outbox" means the event is written in the same transaction and relayed afterwards (ADR-0006).

## 1. Reserve a car (hold)

FR-BKG-001 to 005, RULE-10 to RULE-12, F-01.

```mermaid
sequenceDiagram
    autonumber
    actor C as Customer
    participant W as Customer web
    participant G as Gateway
    participant B as Booking service
    participant DB as booking_db
    C->>W: Reserve
    W->>G: POST /v1/bookings (Idempotency-Key K)
    G->>G: verify JWT, rate limit, correlation ID
    G->>B: forward
    B->>DB: idempotency key K seen?
    alt seen with same body
        B-->>G: 201 original booking
    else new
        B->>B: validate dates, verified email, pending limit
        B->>DB: BEGIN
        B->>DB: SELECT vehicle_copy FOR UPDATE (serialise this car)
        B->>DB: expire stale overlapping holds, deactivate their blocks
        B->>DB: INSERT booking (quote, policy snapshot) + calendar_block
        alt exclusion constraint violated (23P01)
            DB-->>B: overlap
            B->>DB: ROLLBACK
            B-->>G: 409 VEHICLE_NOT_AVAILABLE
        else ok
            B->>DB: INSERT outbox BookingCreated
            B->>DB: COMMIT
            B-->>G: 201 PENDING_PAYMENT, holdExpiresAt
        end
    end
    G-->>W: response
    W-->>C: checkout with 15:00 countdown
```

## 2. Pay and confirm (happy path)

FR-PAY-001 to 006, FR-BKG-006, FR-NTF-001, NFR-PERF-005.

```mermaid
sequenceDiagram
    autonumber
    actor C as Customer
    participant W as Customer web
    participant G as Gateway
    participant P as Payment service
    participant X as Payment provider
    participant R as Redpanda
    participant B as Booking service
    participant N as Notification service
    C->>W: enter card in provider field (token only)
    W->>G: POST /v1/bookings/{id}/payments (Idempotency-Key)
    G->>P: forward
    P->>P: payable known? hold valid? no attempt PROCESSING?
    P->>P: INSERT attempt PROCESSING (unique: one in progress)
    P->>X: create charge (attempt idempotency key)
    X-->>P: accepted
    P-->>W: 202 PROCESSING
    W-->>C: "Payment received, confirming"
    X->>G: webhook charge.succeeded (signed)
    G->>P: raw body
    P->>P: verify signature and timestamp, dedupe by provider event ID
    P->>P: attempt SUCCEEDED, payment captured + outbox PaymentSucceeded (one transaction)
    P->>R: relay PaymentSucceeded
    R->>B: PaymentSucceeded
    B->>B: inbox check; hold still valid? CONFIRMED + outbox BookingConfirmed
    B->>R: relay BookingConfirmed
    R->>N: BookingConfirmed
    N->>N: inbox check; fetch contact from Identity; send email
    W->>G: poll GET /v1/bookings/{id}
    G->>B: forward
    B-->>W: CONFIRMED
    W-->>C: confirmation page
```

## 3. Payment succeeds after the hold expired

RULE-08, FR-BKG-008, F-09, F-06.

```mermaid
sequenceDiagram
    autonumber
    participant X as Payment provider
    participant P as Payment service
    participant R as Redpanda
    participant B as Booking service
    participant N as Notification service
    Note over B: hold expires while the attempt is PROCESSING
    B->>B: booking EXPIRED, block released + outbox ReservationExpired
    X->>P: webhook charge.succeeded (late)
    P->>P: SUCCEEDED + outbox PaymentSucceeded
    P->>R: PaymentSucceeded
    R->>B: PaymentSucceeded
    B->>B: RULE-08: car free? pickup at least 2 h away? no other booking by this customer?
    alt all true
        B->>B: lock car, insert block, CONFIRMED (confirmedVia LATE_PAYMENT)
        B->>R: BookingConfirmed
        R->>N: send confirmation
    else any false
        B->>R: LateConfirmationRejected
        R->>P: LateConfirmationRejected
        P->>P: refund full amount (source LATE_PAYMENT, idempotent)
        P->>X: refund
        X-->>P: refund.succeeded
        P->>R: RefundProcessed
        R->>N: "Payment refunded, car no longer available"
    end
    Note over P,B: If any event is delayed, reconciliation (every 5 min) finds the unsettled payment and drives the same decision
```

## 4. Cancel with refund

FR-BKG-010, FR-BKG-011, FR-PAY-008, RULE-22, RULE-43.

```mermaid
sequenceDiagram
    autonumber
    actor C as Customer
    participant G as Gateway
    participant B as Booking service
    participant R as Redpanda
    participant P as Payment service
    participant X as Payment provider
    participant N as Notification service
    C->>G: GET cancellation-preview
    G->>B: forward
    B-->>C: refund 100.00 (tier HALF_24H, policy v1)
    C->>G: POST cancel (expectedRefund 100.00, Idempotency-Key)
    G->>B: forward
    B->>B: recompute with stored policy; matches? (else 409 REFUND_CHANGED)
    B->>B: CANCELLED, refundDue 100.00, block inactive + outbox BookingCancelled
    B-->>C: cancelled, refund pending
    B->>R: BookingCancelled
    R->>P: BookingCancelled
    P->>P: refund row (source CANCELLATION, unique) + check refunded <= captured
    P->>X: refund 100.00
    alt success
        X-->>P: refund.succeeded
        P->>R: RefundProcessed
        R->>B: timeline, refund status
        R->>N: refund email with amount, date, bank timing
    else failure after retries
        P->>R: RefundFailed
        R->>B: show "refund delayed"
        Note over P: refund appears in the admin refund queue
    end
```

## 5. Schedule maintenance (synchronous conflict check)

FR-FLT-014, FR-FLT-015, RULE-33, the one Fleet-to-Booking synchronous call.

```mermaid
sequenceDiagram
    autonumber
    actor O as Operator admin
    participant G as Gateway
    participant F as Fleet service
    participant B as Booking service
    O->>G: POST /v1/fleet/vehicles/{id}/maintenance
    G->>F: forward (operator owns this vehicle?)
    F->>F: validate window
    F->>B: PUT /internal/v1/vehicles/{id}/maintenance-blocks/{mid} (timeout 2 s)
    B->>B: lock car, insert maintenance block (exclusion constraint)
    alt overlap with bookings
        B-->>F: 409 with conflicting booking references
        F-->>O: nothing saved, list of conflicts
    else accepted
        B-->>F: 201 block id
        F->>F: save window with block id + outbox MaintenanceScheduled
        F-->>O: saved
    else Booking unavailable or timeout
        F-->>O: 503 "try again", nothing saved
    end
    Note over F,B: If Fleet crashes after Booking accepted, the PUT is retried with the same maintenance ID (idempotent); a nightly check removes blocks with no matching window
```
