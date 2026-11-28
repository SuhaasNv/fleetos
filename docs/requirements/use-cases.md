# Use Cases

| | |
|---|---|
| Status | Draft v0.1, awaiting owner review (Sprint 1) |
| Last updated | 2026-11-28 |
| Related | [Functional requirements](functional-requirements.md) · [Business workflows](business-workflows.md) · [Personas](../product/04-user-personas.md) |

Mermaid has no UML use-case diagram, so the diagrams use flowcharts: actors are on the outside, use cases are rounded boxes inside the system boundary. Detailed specifications follow for the use cases where most can go wrong.

## 1. Actors

| Actor | Type | Description |
|---|---|---|
| Guest | Human | Not signed in |
| Customer | Human | `CUSTOMER` role |
| Operator admin | Human | `OPERATOR_ADMIN` role for one operator |
| Operator staff | Human | `OPERATOR_STAFF` role for one operator and some of its locations |
| Platform admin | Human | `PLATFORM_ADMIN` role |
| Payment provider | External system | Charges cards, sends webhooks (simulated first) |
| Email provider | External system | Delivers email (Mailpit locally) |
| Scheduler | Time | Triggers expiry, reconciliation and no-show jobs |

## 2. Customer and guest

```mermaid
flowchart LR
    Guest([Guest])
    Customer([Customer])
    PSP([Payment provider])
    Mail([Email provider])
    subgraph FleetOS
        UC01(UC-01 Register and verify email)
        UC02(UC-02 Sign in and manage sessions)
        UC03(UC-03 Reset password)
        UC04(UC-04 Search vehicles)
        UC05(UC-05 View vehicle and quote)
        UC06(UC-06 Reserve vehicle)
        UC07(UC-07 Pay for booking)
        UC08(UC-08 Cancel booking)
        UC09(UC-09 Request refund review)
        UC10(UC-10 Review vehicle)
        UC11(UC-11 Manage profile)
    end
    Guest --- UC01
    Guest --- UC03
    Guest --- UC04
    Guest --- UC05
    Customer --- UC02
    Customer --- UC04
    Customer --- UC05
    Customer --- UC06
    Customer --- UC07
    Customer --- UC08
    Customer --- UC09
    Customer --- UC10
    Customer --- UC11
    UC07 --- PSP
    UC08 --- PSP
    UC01 --- Mail
    UC03 --- Mail
    UC06 -. includes .-> UC05
    UC07 -. extends .-> UC06
```

## 3. Operator

```mermaid
flowchart LR
    OA([Operator admin])
    OS([Operator staff])
    PSP([Payment provider])
    subgraph FleetOS
        UC20(UC-20 Manage vehicles and photos)
        UC21(UC-21 Manage locations)
        UC22(UC-22 Schedule maintenance)
        UC23(UC-23 Invite and manage staff)
        UC24(UC-24 Cancel a booking as operator)
        UC25(UC-25 View utilisation and revenue)
        UC30(UC-30 View today's pickups and returns)
        UC31(UC-31 Record pickup)
        UC32(UC-32 Record return)
        UC33(UC-33 Mark no-show)
    end
    OA --- UC20
    OA --- UC21
    OA --- UC22
    OA --- UC23
    OA --- UC24
    OA --- UC25
    OA --- UC30
    OS --- UC30
    OS --- UC31
    OS --- UC32
    OS --- UC33
    UC24 --- PSP
    UC22 -. may require .-> UC24
```

## 4. Platform admin and system

```mermaid
flowchart LR
    PA([Platform admin])
    Sched([Scheduler])
    PSP([Payment provider])
    subgraph FleetOS
        UC40(UC-40 Onboard operator)
        UC41(UC-41 Manage users and roles)
        UC42(UC-42 Decide refund review)
        UC43(UC-43 Investigate booking timeline)
        UC44(UC-44 Search audit log)
        UC45(UC-45 Monitor service health)
        UC46(UC-46 Moderate reviews)
        UC47(UC-47 Manage categories)
        UC50(UC-50 Expire unpaid holds)
        UC51(UC-51 Reconcile payments and bookings)
        UC52(UC-52 Auto-mark no-shows)
    end
    PA --- UC40
    PA --- UC41
    PA --- UC42
    PA --- UC43
    PA --- UC44
    PA --- UC45
    PA --- UC46
    PA --- UC47
    Sched --- UC50
    Sched --- UC51
    Sched --- UC52
    UC42 --- PSP
    UC51 --- PSP
```

## 5. Detailed specifications

### UC-06 Reserve vehicle

| | |
|---|---|
| Primary actor | Customer |
| Goal | Hold a specific vehicle for a rental period while paying |
| Preconditions | Signed in; email verified; fewer than RULE-12 pending bookings |
| Trigger | Customer presses "Reserve" on the vehicle details page |
| Requirements | FR-BKG-001 to 005, FR-PRC-002, FR-AVL-002, RULE-07, RULE-10 to 16 |

**Main flow**
1. Customer confirms dates and ticks the age and licence declaration.
2. The client sends the reservation with a new idempotency key.
3. The system validates the dates (RULE-02 to RULE-06).
4. In one Booking database transaction the system expires overlapping holds whose time has passed, checks for overlapping calendar blocks (bookings and maintenance), and creates the booking in `PENDING_PAYMENT` with the quote, the cancellation policy version and a hold expiring in 15 minutes.
5. The system returns the booking with its reference, quote and hold expiry.
6. The client shows checkout with a countdown.

**Alternative and error flows**
- 3a. Invalid dates: the system explains which rule failed; nothing is created.
- 4a. Another booking won the vehicle: "This car was just booked for these dates", with similar available vehicles.
- 4b. Customer already has the maximum pending bookings: the system says so and links to them.
- 2a. The same request is retried (network failure, double click): the original booking is returned, no second hold.
- 4c. Vehicle retired or operator suspended since the search: treated as 4a.

**Postconditions**: one booking in `PENDING_PAYMENT` holding the vehicle until expiry; `BookingCreated` recorded.

### UC-07 Pay for booking

| | |
|---|---|
| Primary actor | Customer; supporting actor Payment provider |
| Goal | Pay the quote total and get a confirmed booking |
| Preconditions | Booking in `PENDING_PAYMENT` with an unexpired hold; attempts left (RULE-13) |
| Requirements | FR-PAY-001 to 009, FR-BKG-006 to 008, RULE-08, RULE-13, RULE-14 |

**Main flow**
1. Customer enters card details in the provider's hosted field; FleetOS receives only a token.
2. The client starts the payment with an idempotency key.
3. The system creates the payment for the quote total and calls the provider.
4. The provider accepts the charge; the payment is `PROCESSING`.
5. The provider reports success by webhook; the system verifies the signature, records `SUCCEEDED` and publishes `PaymentSucceeded`.
6. The booking becomes `CONFIRMED`; the confirmation page updates; the confirmation email and receipt are sent.

**Alternative and error flows**
- 4a. Declined: the attempt fails; the customer may retry while the hold lasts. After the third failure the booking becomes `PAYMENT_FAILED`.
- 4b. Provider timeout: the payment stays `PROCESSING`; the system polls the provider; the customer sees "We are confirming your payment".
- 4c. Customer tries again while an attempt is still `PROCESSING`: refused with "your previous payment is still being confirmed" (RULE-13).
- 5a. Webhook arrives twice: the second is acknowledged and ignored.
- 5b. Webhook never arrives: polling or reconciliation (UC-51) applies the result.
- 6a. Success arrives after the hold expired: RULE-08.
- 6b. Email fails: the booking stays confirmed; the email is retried (FR-NTF-011).

**Postconditions**: either a `CONFIRMED` booking with a `SUCCEEDED` payment, or no charge, or a full refund.

### UC-08 Cancel booking

| | |
|---|---|
| Primary actor | Customer |
| Preconditions | Booking is `PENDING_PAYMENT` (no attempt in progress) or `CONFIRMED` and before pickup |
| Requirements | FR-BKG-009 to 011, FR-PAY-008, RULE-21 to 23 |

**Main flow**
1. Customer opens the booking and chooses "Cancel".
2. The system shows the refund amount and the policy tier.
3. Customer confirms.
4. The booking becomes `CANCELLED` with the refund amount recorded; the vehicle is released.
5. A refund is issued if the amount is above zero; the customer gets the cancellation email, then the refund email.

**Alternative flows**
- 2a. Pickup time passed: cancellation not offered; the customer can request a refund review instead.
- 3a. Time crosses a policy boundary between preview and confirmation: the system recalculates and asks again.
- 5a. Refund fails after retries: it goes to the admin refund queue; the customer sees "refund delayed".

### UC-22 Schedule maintenance

| | |
|---|---|
| Primary actor | Operator admin |
| Requirements | FR-FLT-014 to 016, RULE-33 |

**Main flow**: choose vehicle and window, submit; the system checks for overlapping blocking bookings; none found, window saved; vehicle unavailable for that period.

**Alternative**: overlapping bookings found: the system lists them and saves nothing. The operator moves the window or cancels those bookings (UC-24, full refund) and tries again.

### UC-31 Record pickup

| | |
|---|---|
| Primary actor | Operator staff |
| Preconditions | Booking `CONFIRMED` at the staff member's location; within the pickup window (RULE-28) |
| Requirements | FR-BKG-016, FR-OPS-001 to 003 |

**Main flow**: staff finds the booking; checks licence and identity in person; confirms the vehicle plate shown; enters odometer; confirms pickup. Booking becomes `ACTIVE`.

**Alternative**: outside the window: the action is disabled with the reason. Customer cannot show a valid licence or ID: staff record a no-show (RULE-25). Only an operator admin can instead cancel with a full refund (UC-24).

### UC-42 Decide refund review

| | |
|---|---|
| Primary actor | Platform admin |
| Requirements | FR-PAY-011, 012, RULE-26, RULE-27 |

**Main flow**: admin opens the queue; reads the reason and booking timeline; approves an amount up to the refundable remainder, or rejects with a reason; the customer is told; the decision is audited.

### UC-51 Reconcile payments and bookings

| | |
|---|---|
| Primary actor | Scheduler |
| Requirements | FR-PAY-013, RULE-08, NFR-CON-002 |

**Main flow** (every 5 minutes)
1. Find payments `PROCESSING` for longer than a threshold; ask the provider for their status; apply it.
2. Find `SUCCEEDED` payments that are not settled (glossary). If the booking expired or failed, apply RULE-08. If it was cancelled, issue the missing part of the refund it recorded (which may be 0%, so a 0% cancellation is already settled and is left alone).
3. Find bookings with more than one `SUCCEEDED` charge; refund every charge after the first automatically.
4. Find bookings `CONFIRMED` without a `SUCCEEDED` payment; raise an alert (this must never happen).
5. Every action uses the refund idempotency rule (RULE-43), so running the job twice changes nothing. Record each mismatch and action; publish a daily report.
