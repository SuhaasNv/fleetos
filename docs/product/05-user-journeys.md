# User Journey Maps

| | |
|---|---|
| Status | Draft v0.1, awaiting owner review (Sprint 1) |
| Last updated | 2026-11-28 |
| Related | [Personas](04-user-personas.md) · [Business workflows](../requirements/business-workflows.md) · [Use cases](../requirements/use-cases.md) |

Each journey shows the stages a persona goes through, how they feel at each step (1 = frustrated, 5 = delighted, scored for the *target* experience), and the pain points FleetOS must remove. Scores are design intent, not measurements.

---

## J1. Maya books a car for a weekend trip

```mermaid
journey
    title J1 Maya books a car for a weekend trip
    section Discover
      Open FleetOS on phone: 4: Maya
      Search city and Fri to Sun dates: 4: Maya
      Filter automatic, 4 seats, sort by price: 5: Maya
    section Decide
      Open vehicle details and photos: 4: Maya
      See price breakdown with tax: 5: Maya
      Read reviews: 4: Maya
    section Book
      Sign in or register: 2: Maya
      Verify email: 2: Maya
      Hold starts, 15 minute timer shown: 4: Maya
      Pay: 3: Maya
    section Confirm
      See confirmation page: 5: Maya
      Receive confirmation email: 5: Maya
```

| Stage | What Maya does | Touchpoint | Pain point to remove | FleetOS response | Requirements |
|---|---|---|---|---|---|
| Discover | Searches by location and dates | Customer web, search | Results that later turn out unavailable | Search shows only vehicles free for the dates; final check at reservation | FR-AVL-001, FR-AVL-002 |
| Decide | Compares cars and prices | Vehicle details page | Price surprises | Full breakdown (days × rate, tax, total) before sign-in | FR-PRC-001, FR-PRC-003 |
| Book | Registers, verifies, reserves | Auth pages, checkout | Losing the car while registering | Hold is created only after sign-in, so the timer starts when Maya is ready to pay; search state is kept across sign-in | FR-IAM-001, FR-BKG-001 |
| Pay | Enters payment details | Provider-hosted payment step | Fear of being charged twice on a slow network | Idempotent payment; double clicks and retries cannot create a second charge | FR-PAY-002, FR-PAY-004 |
| Confirm | Reads confirmation | Confirmation page, email | Not knowing if it worked | Clear pending state while the payment result arrives, then confirmed state; email within 2 minutes | FR-BKG-006, FR-NTF-001 |

**Moment of truth:** the step between "Pay" and "Confirmed". If the payment result is delayed, Maya must see "Payment received, confirming your booking" and never a false failure. See workflow [WF-02](../requirements/business-workflows.md#wf-02-book-and-pay).

---

## J2. Maya cancels and gets a refund

```mermaid
journey
    title J2 Maya cancels a booking
    section Find booking
      Open My bookings: 4: Maya
      Select upcoming booking: 4: Maya
    section Cancel
      See refund amount before confirming: 5: Maya
      Confirm cancellation: 4: Maya
    section Refund
      Receive cancellation email: 4: Maya
      See refund status on booking: 4: Maya
      Receive refund email: 5: Maya
```

| Stage | Pain point to remove | FleetOS response | Requirements |
|---|---|---|---|
| Cancel | Not knowing what will be refunded | Refund amount calculated from the cancellation policy and shown before confirming | FR-BKG-010, FR-BKG-011 |
| Refund | Silence after cancelling | Refund status visible on the booking (requested, processing, refunded) and emailed | FR-PAY-008, FR-NTF-004 |
| Dispute | Policy gives no refund but there was a reason (illness, flight cancelled) | "Request a refund review" with a reason, decided by an admin | FR-PAY-011 |

---

## J3. Daniel adds a vehicle and schedules maintenance

```mermaid
journey
    title J3 Daniel adds a vehicle and books it into the workshop
    section List vehicle
      Open fleet dashboard: 4: Daniel
      Add vehicle details and photos: 3: Daniel
      Set daily rate and location: 4: Daniel
      Publish vehicle: 5: Daniel
    section Maintenance
      Open vehicle calendar: 4: Daniel
      Add service window next Tuesday: 4: Daniel
      See conflict with an existing booking: 3: Daniel
      Choose another window: 4: Daniel
```

| Stage | Pain point to remove | FleetOS response | Requirements |
|---|---|---|---|
| List | Re-typing data, unclear required fields | One form with validation, draft state until published | FR-FLT-001, FR-FLT-004 |
| Photos | Large uploads failing | Size and type limits, progress, retry | FR-FLT-006 |
| Maintenance | Workshop time silently overlapping a confirmed rental | Conflicts shown before saving; operator must resolve (move window or cancel booking with full refund) | FR-FLT-014, FR-FLT-015 |

---

## J4. Lin runs a busy pickup and return shift

```mermaid
journey
    title J4 Lin handles pickups and returns
    section Start of shift
      Open today view for airport location: 5: Lin
    section Pickup
      Find booking by reference: 5: Lin
      Check licence in person: 3: Lin
      Mark picked up: 5: Lin
    section Return
      Find active booking: 5: Lin
      Record return time and mileage: 4: Lin
      Mark returned: 5: Lin
    section No show
      Mark no show after grace period: 4: Lin
```

| Stage | Pain point to remove | FleetOS response | Requirements |
|---|---|---|---|
| Start of shift | Not knowing the day's workload | Today's pickups and returns per location, sorted by time | FR-OPS-001 |
| Pickup | Slow lookup | Search by reference, name or plate | FR-OPS-002 |
| Pickup | Wrong car handed over | Booking shows plate and photo of the reserved vehicle | FR-OPS-003 |
| Return | Paper return forms | Return time and odometer recorded on the booking | FR-BKG-017 |
| No show | Car blocked all day by a customer who never came | No-show action after the grace period releases the car | FR-BKG-018 |

---

## J5. Priya resolves "I paid but my booking is not confirmed"

This is the most important operational journey because it covers the hardest failure in the system: the payment succeeded but the booking did not get confirmed in time.

```mermaid
journey
    title J5 Priya investigates a paid but unconfirmed booking
    section Ticket
      Customer reports a charge without confirmation: 2: Priya
    section Investigate
      Search booking by reference: 4: Priya
      Open booking timeline: 5: Priya
      See payment succeeded and booking expired: 4: Priya
    section Resolve
      See reconciliation already auto-refunded or confirmed: 5: Priya
      Add a note and reply to customer: 4: Priya
```

| Stage | Pain point to remove | FleetOS response | Requirements |
|---|---|---|---|
| Investigate | Piecing together logs from several systems | One timeline: booking state changes, payment attempts, webhooks, events, emails, with correlation ID | FR-ADM-007 |
| Resolve | Manual fixes that cause new errors | Reconciliation resolves the mismatch automatically (confirm if the car is still free, otherwise full refund); admin sees the outcome | FR-PAY-013, RULE-08 |
| Follow-up | No record of what was done | Admin note and action recorded in the audit log | FR-ADM-010 |

**Target:** by the time a customer could open a ticket, reconciliation has already fixed the state. The admin's job is to explain, not to repair.
