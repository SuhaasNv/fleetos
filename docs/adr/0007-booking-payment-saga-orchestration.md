# 0007. Booking orchestrates the booking and payment saga

| | |
|---|---|
| Status | Accepted (gate G2, 2026-11-28) |
| Date | 2026-11-28 |
| Requirements | FR-BKG-006 to 008, FR-PAY-008, FR-PAY-013, RULE-08, RULE-13, RULE-43, NFR-CON-002, WF-02, WF-04, WF-05 |

## Context

A booking needs a hold in Booking's database and a charge in Payment's database. There is no transaction that spans both. The brief asks for the saga pattern, with compensation, timeouts and recovery when payment succeeds but confirmation is delayed.

## Problem

How do Booking and Payment reach a consistent end state (confirmed and paid, or released and not charged, or refunded) when either side can be slow, fail or receive messages twice and out of order?

## Decision

**An orchestrated saga whose state machine lives in the Booking aggregate.** Booking decides what the booking becomes; Payment decides what happened to money. They exchange events; reconciliation is the safety net.

```mermaid
stateDiagram-v2
    [*] --> Held: customer reserves (hold 15 min)
    Held --> Confirmed: PaymentSucceeded, hold valid
    Held --> Held: PaymentFailed, attempts left
    Held --> PaymentFailed: PaymentFailed, no attempts left
    Held --> Expired: hold timeout
    Expired --> Confirmed: late PaymentSucceeded, RULE-08 met
    Expired --> RefundRequested: late PaymentSucceeded, RULE-08 not met
    Confirmed --> Cancelled: cancel (refund due from stored policy)
    Cancelled --> RefundRequested: refund due above 0
    RefundRequested --> [*]: RefundProcessed
```

| Step | Owner | Compensation if a later step fails |
|---|---|---|
| Create hold | Booking (local transaction, ADR-0005) | Hold expires; block released |
| Charge | Payment (provider call with idempotency key) | Refund, requested by Booking with a source-based idempotency key (RULE-43) |
| Confirm | Booking, on `PaymentSucceeded` | Cancellation with policy refund |
| Notify | Notification | None needed; notifications never compensate (FR-NTF-011) |

**Timeouts and recovery**
- The hold expiry (15 minutes) is the saga's timeout for the payment step.
- A payment result arriving after the timeout is handled by RULE-08 (confirm if still possible, otherwise refund).
- A payment stuck in `PROCESSING` is polled by Payment; reconciliation every 5 minutes settles anything the events missed (FR-PAY-013).
- Only one payment attempt may be in progress per booking (RULE-13), so a retry can never create a second charge; any duplicate charge that still happens is refunded by reconciliation.

## Alternatives considered

| Option | Why not |
|---|---|
| **Choreography** (each service reacts to others' events, no single owner of the flow) | Fine for two steps, but the rules here (late payments, attempt limits, refunds by policy) would be spread over two services and hard to see or test. One state machine in one aggregate is easier to reason about |
| Separate orchestrator service | A seventh deployable that holds no data of its own; the booking aggregate already is the natural owner of "what state is this rental in" |
| Two-phase commit across services | Not available across these systems; would couple their availability |
| Pay first, then reserve | The car can be taken during payment, leaving a charge with nothing to show for it |

## Consequences

- The whole booking flow is visible in one state machine with unit tests for every transition (NFR-MNT-003, 90% branch coverage).
- Payment stays a reusable participant that knows nothing about holds or cancellation tiers.
- The system is eventually consistent between the two databases for a few seconds (NFR-PERF-005); the customer sees "confirming" in that gap (PD-12).

## Trade-offs

Orchestration concentrates logic in Booking, which becomes the most complex service; mitigated by keeping the state machine in pure domain code and testing every failure scenario (F-02, F-06, F-08, F-09).
