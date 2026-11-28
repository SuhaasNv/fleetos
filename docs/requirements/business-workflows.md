# Business Workflows

| | |
|---|---|
| Status | Draft v0.1, awaiting owner review (Sprint 1) |
| Last updated | 2026-11-28 |
| Related | [Business rules](business-rules.md) · [Use cases](use-cases.md) · [User journeys](../product/05-user-journeys.md) |

These are **business** views: who does what, in what order, and what happens when something goes wrong. They deliberately say nothing about services, queues or databases. Sprint 2 turns them into sequence diagrams and event contracts, and the two must stay consistent.

## Domain events (first cut)

An event-storming pass over the workflows below gives this list of business facts. Sprint 2 assigns each to a service and versions its contract.

| Event | Raised when | Interested parties |
|---|---|---|
| UserRegistered | A customer account is created | Notifications |
| EmailVerified | A user verifies their email | Booking (may book) |
| OperatorOnboarded | Admin creates an operator | Fleet, Notifications |
| VehicleCreated / VehicleUpdated / VehicleRetired | Fleet data changes | Booking (search and availability copy) |
| VehicleStatusChanged | Operational status changes | Booking |
| MaintenanceScheduled / MaintenanceCancelled | Maintenance window changes | Booking |
| BookingCreated | A hold is created | Payment, analytics |
| VehicleReserved | The hold claims the vehicle for the period | Analytics |
| PaymentInitiated | A payment attempt starts | Booking (timeline) |
| PaymentSucceeded | The provider confirms the charge | Booking, Notifications |
| PaymentFailed | An attempt is declined | Booking, Notifications |
| BookingConfirmed | Booking is confirmed | Notifications, analytics |
| ReservationExpired | Hold expired unpaid | Notifications, analytics |
| BookingPaymentFailed | Final attempt failed | Notifications |
| BookingCancelled | Customer, operator or no-show cancellation, with refund amount | Payment, Notifications |
| BookingStarted / BookingCompleted | Pickup / return recorded | Analytics, Reviews |
| RefundProcessed / RefundFailed | Refund outcome | Booking, Notifications |
| UserSuspended / AccountDeleted | Admin suspension or customer deletion | All services holding that user's data |

---

## WF-01. Registration and verification

```mermaid
flowchart TD
    A[Guest submits registration] --> B{Email already registered?}
    B -- yes --> C[Show the same neutral message<br/>and email the owner of that address]
    B -- no --> D[Create account as CUSTOMER<br/>unverified]
    D --> E[Send verification email]
    E --> F{Link used within 24 h?}
    F -- yes --> G[Mark verified<br/>customer may book]
    F -- no --> H[Link expired<br/>customer requests a new one]
    H --> E
```

The neutral response in C stops attackers from using registration to find out which emails have accounts.

## WF-02. Book and pay

```mermaid
flowchart TD
    subgraph Customer
        S1[Choose vehicle and dates] --> S2[Press Reserve]
        S5[Enter payment details] --> S6[Submit payment]
        S9[See confirmation]
        S10[Retry with another card]
    end
    subgraph FleetOS
        S3{Still available?}
        S4[Create booking PENDING_PAYMENT<br/>hold 15 min, quote stored]
        S7{Payment result}
        S8[Confirm booking<br/>send confirmation and receipt]
        S11{Attempts left and hold valid?}
        S12[PAYMENT_FAILED<br/>release vehicle]
        S13[Show 'confirming payment'<br/>keep checking provider]
        S14[Hold expires: EXPIRED<br/>release vehicle]
    end
    subgraph Provider[Payment provider]
        P1[Process charge]
    end
    S2 --> S3
    S3 -- no --> X[Show 'just booked'<br/>and alternatives]
    S3 -- yes --> S4 --> S5
    S6 --> P1 --> S7
    S7 -- success --> S8 --> S9
    S7 -- declined --> S11
    S11 -- yes --> S10 --> S6
    S11 -- no --> S12
    S7 -- no answer --> S13
    S13 -- success later --> S8
    S4 -. no payment in 15 min .-> S14
```

**Key points**
- Availability is checked and the hold created in one database transaction in the Booking service, which owns every calendar block (bookings and maintenance), so two customers can never both get the car (RULE-07, RULE-10, FR-BKG-004).
- Customers can retry a declined card within the hold, but only one attempt can be in progress at a time, so a slow first attempt and a retry can never both charge (RULE-13).
- A slow provider never leads to a false failure message (PD-12).
- If a success arrives after S14, WF-04 applies.

## WF-03. Hold expiry

```mermaid
flowchart TD
    A[Booking PENDING_PAYMENT] --> B{Hold expiry time reached?}
    B -- no --> A
    B -- yes --> C{Payment attempt in progress?}
    C -- no --> D[Mark EXPIRED<br/>vehicle released<br/>optional email]
    C -- yes --> E[Mark EXPIRED<br/>vehicle released<br/>payment outcome handled by WF-04]
```

An expired hold stops blocking the vehicle at its expiry time even if the expiry job is late (RULE-10). The job only tidies up state and sends the email.

## WF-04. Payment succeeds after the hold expired

This is the hardest case in the system: money has been taken but the booking is no longer valid.

```mermaid
flowchart TD
    A[Payment SUCCEEDED for a booking<br/>that is EXPIRED or PAYMENT_FAILED] --> B{Vehicle still free,<br/>pickup at least 2 h away,<br/>and no other booking by this<br/>customer for that period?}
    B -- yes --> C[Re-claim the vehicle and confirm<br/>booking reason: late payment]
    C --> D[Send confirmation]
    B -- no --> E[Refund in full automatically]
    E --> F[Email: payment refunded,<br/>car no longer available,<br/>link to similar cars]
    A -.-> G[Reconciliation every 5 min<br/>catches it if the event is delayed]
    G --> B
```

The rule (RULE-08) means a successful payment always ends in a confirmed booking or a full refund, whichever path delivers the news first: the event, provider polling, or reconciliation. Every path must be safe to run more than once.

## WF-05. Cancellation and refund

```mermaid
flowchart TD
    A[Customer chooses Cancel] --> B{Booking state}
    B -- PENDING_PAYMENT --> C[Cancel, no charge<br/>release vehicle]
    B -- CONFIRMED, before pickup --> D[Calculate refund from the policy<br/>stored on the booking<br/>48h+: 100%, 24-48h: 50%, under 24h: 0%<br/>within 30 min of confirming: 100%]
    B -- ACTIVE or later --> E[Not allowed<br/>offer refund review]
    D --> F[Show amount, customer confirms]
    F --> G[CANCELLED, vehicle released<br/>cancellation email]
    G --> H{Refund above 0?}
    H -- no --> I[Done]
    H -- yes --> J[Issue refund]
    J --> K{Refund succeeded?}
    K -- yes --> L[Refund email]
    K -- no, after retries --> M[Admin refund queue<br/>customer sees 'refund delayed']
```

Operator cancellations follow the same path with a 100% refund and a required reason (RULE-24).

## WF-06. Refund review

```mermaid
flowchart TD
    A[Customer requests review with reason] --> B{Eligible?<br/>CANCELLED or COMPLETED,<br/>within 30 days, none open}
    B -- no --> C[Explain why not]
    B -- yes --> D[Admin queue]
    D --> E{Admin decision}
    E -- approve amount --> F[Refund up to refundable remainder]
    E -- reject --> G[Record reason]
    F --> H[Notify customer]
    G --> H
```

## WF-07. Pickup, return and no-show

```mermaid
flowchart TD
    A[Booking CONFIRMED] --> B{Customer arrives<br/>within pickup window?}
    B -- yes --> C[Staff checks licence and ID in person]
    C --> D{Documents OK?}
    D -- yes --> E[Record pickup and odometer<br/>ACTIVE]
    D -- no --> F[Staff records no-show<br/>RULE-25, 0% refund]
    B -- no, 3h grace passed --> G[Staff may mark no-show<br/>CANCELLED NO_SHOW, 0% refund]
    B -- no, 24h passed --> H[System marks no-show]
    E --> I[Customer returns vehicle]
    I --> J[Record return and odometer<br/>COMPLETED, late flag if after planned time]
    J --> K[Vehicle bookable after turnaround buffer]
    J --> L[Review invitation]
```

## WF-08. Maintenance scheduling

```mermaid
flowchart TD
    A[Operator enters maintenance window] --> B{Booking service:<br/>overlaps a calendar block?}
    B -- no --> C[Save window<br/>vehicle unavailable for that time]
    B -- yes --> D[Show conflicting bookings<br/>nothing saved]
    D --> E{Operator choice}
    E -- move window --> A
    E -- cancel bookings --> F[Operator cancellation<br/>100% refund, customers emailed]
    F --> A
```

## WF-09. Operator onboarding

```mermaid
flowchart TD
    A[Admin creates operator<br/>business name, contact] --> B[Admin invites first operator admin by email]
    B --> C{Invite accepted within 72h?}
    C -- no --> D[Admin re-sends invite]
    D --> C
    C -- yes --> E[Operator admin sets password<br/>Argon2id hash stored]
    E --> F[Operator adds locations and vehicles]
    F --> G[Vehicles listed<br/>appear in search]
```

---

## Booking lifecycle

```mermaid
stateDiagram-v2
    [*] --> PENDING_PAYMENT: customer reserves (hold 15 min)
    PENDING_PAYMENT --> CONFIRMED: payment succeeded
    PENDING_PAYMENT --> PAYMENT_FAILED: final attempt declined
    PENDING_PAYMENT --> EXPIRED: hold expired unpaid
    PENDING_PAYMENT --> CANCELLED: customer abandons
    EXPIRED --> CONFIRMED: late payment, RULE-08 conditions met
    PAYMENT_FAILED --> CONFIRMED: late payment, RULE-08 conditions met
    CONFIRMED --> ACTIVE: pickup recorded
    CONFIRMED --> CANCELLED: customer, operator or no-show
    ACTIVE --> COMPLETED: return recorded
    COMPLETED --> [*]
    CANCELLED --> [*]
    PAYMENT_FAILED --> [*]
    EXPIRED --> [*]
```

| From | To | Who | Condition |
|---|---|---|---|
| (new) | PENDING_PAYMENT | Customer | Verified, available, under pending limit |
| PENDING_PAYMENT | CONFIRMED | System | Payment succeeded |
| PENDING_PAYMENT | PAYMENT_FAILED | System | Third attempt declined |
| PENDING_PAYMENT | EXPIRED | System | Hold expiry passed without success |
| PENDING_PAYMENT | CANCELLED | Customer | No attempt in progress |
| EXPIRED | CONFIRMED | System | Late success and RULE-08 conditions met (otherwise full refund, state stays EXPIRED) |
| PAYMENT_FAILED | CONFIRMED | System | Late success of an attempt that was still being confirmed, and RULE-08 conditions met (otherwise full refund) |
| CONFIRMED | ACTIVE | Operator staff | Within pickup window |
| CONFIRMED | CANCELLED | Customer | Before pickup; refund by the stored policy (RULE-22) |
| CONFIRMED | CANCELLED | Operator admin | Before pickup; reason required; 100% refund (RULE-24) |
| CONFIRMED | CANCELLED | Platform admin | Platform policy; reason required; 100% refund (FR-ADM-035) |
| CONFIRMED | CANCELLED | Operator staff | No-show only, after the grace period or failed document check; 0% refund (RULE-25) |
| CONFIRMED | CANCELLED | System | Automatic no-show 24 hours after planned pickup (RULE-25) |
| ACTIVE | COMPLETED | Operator staff | Return recorded |

Any transition not in this table is rejected.

## Payment lifecycle

```mermaid
stateDiagram-v2
    [*] --> CREATED
    CREATED --> PROCESSING: attempt sent to provider
    PROCESSING --> SUCCEEDED: provider confirms
    PROCESSING --> FAILED: provider declines
    FAILED --> PROCESSING: retry, attempts left
    SUCCEEDED --> PARTIALLY_REFUNDED: partial refund
    SUCCEEDED --> REFUNDED: full refund
    PARTIALLY_REFUNDED --> REFUNDED: remaining refunded
    FAILED --> [*]
    REFUNDED --> [*]
```

`PROCESSING` has no timeout transition on purpose: an unknown result stays unknown until the provider answers or reconciliation asks it. Guessing "failed" could leave a real charge without a booking.

## Refund lifecycle

```mermaid
stateDiagram-v2
    [*] --> REQUESTED: source recorded (RULE-43)
    REQUESTED --> PROCESSING: sent to provider
    PROCESSING --> SUCCEEDED: provider confirms
    PROCESSING --> FAILED: provider rejects or retries exhausted
    FAILED --> PROCESSING: retried (automatic, or by an admin)
    SUCCEEDED --> [*]
```

Each refund has exactly one source (RULE-43), so the event handler, provider polling and reconciliation can all ask for "the refund for this cancellation" and only one is ever created. A refund in `FAILED` after automatic retries appears in the admin refund queue.
