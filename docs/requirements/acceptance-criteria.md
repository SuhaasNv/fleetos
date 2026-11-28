# Acceptance Criteria

| | |
|---|---|
| Status | Draft v0.1, awaiting owner review (Sprint 1) |
| Last updated | 2026-11-28 |
| Related | [Functional requirements](functional-requirements.md) · [Ways of working](../project/ways-of-working.md) |

These are epic-level criteria written in Given / When / Then form. Each becomes one or more automated tests. Story-level criteria live with each story in the Notion backlog and must not contradict these.

## Sprint 1 (this sprint)

Sprint 1 is accepted when:

- [ ] Every Sprint 1 deliverable listed in [sprint 1](../project/sprint-01.md) exists in `docs/`.
- [ ] Every functional requirement traces to a business requirement, and every business requirement traces to at least one functional or non-functional requirement.
- [ ] Every requirement referenced in a journey, use case or workflow exists in the functional requirements.
- [x] Every business rule that needed an owner decision has one (answers to Q1 to Q20, 2026-11-28).
- [ ] The epics, stories and sprints are in Notion.
- [ ] The owner has reviewed the documents and approved moving to Sprint 2.

## E1. Accounts and access

```gherkin
Scenario: Unverified customer cannot book
  Given a registered customer who has not verified their email
  When they try to reserve a vehicle
  Then the request is refused with code EMAIL_NOT_VERIFIED
  And no booking is created

Scenario: Password is stored as an Argon2id hash
  Given a customer registers with password "correct horse battery staple"
  When the stored credential is read from the identity database
  Then it starts with "$argon2id$v=19$"
  And it does not contain the password

Scenario: Refresh token reuse revokes the session family
  Given a user signed in and refreshed once, receiving token B in place of token A
  When token A is presented again
  Then the request is refused
  And tokens A and B and all tokens in that family are revoked
  And the user receives a security email

Scenario: Password reset does not reveal accounts
  When a reset is requested for an email that has no account
  Then the response is identical to the response for an existing account
  And no email is sent
```

## E2. Fleet management

```gherkin
Scenario: Operator cannot see another operator's vehicles
  Given operator admins from operator X and operator Y
  When the admin from Y requests a vehicle that belongs to X
  Then the response is 404 Not Found
  And the attempt is recorded in the audit log

Scenario: Maintenance conflicting with a booking is rejected
  Given vehicle V has a CONFIRMED booking from 10 to 12 March
  When the operator schedules maintenance on 11 March
  Then nothing is saved
  And the response lists the conflicting booking reference

Scenario: Rate change does not affect existing bookings
  Given booking B was created at a daily rate of 80.00
  When the operator changes the rate to 95.00
  Then booking B's total is unchanged
  And new quotes use 95.00
```

## E3. Discovery and pricing

```gherkin
Scenario: Search excludes unavailable vehicles
  Given vehicle V has a CONFIRMED booking from 10 to 12 March at location L
  When a guest searches L from 11 to 13 March
  Then V is not in the results

Scenario: Charged days round up
  Given a daily rate of 80.00 and tax of 9%
  When a quote is requested for 24 hours and 1 minute
  Then charged days = 2, subtotal = 160.00, tax = 14.40, total = 174.40

Scenario: Turnaround buffer is respected
  Given vehicle V's booking returns at 10:00 and the operator's buffer is 2 hours
  When a customer asks for V from 11:00
  Then V is not available
  And from 12:00 it is available
```

## E4. Booking engine

```gherkin
Scenario: Only one of many concurrent requests wins
  Given vehicle V is available from 10 to 12 March
  When 100 verified customers reserve V for overlapping periods at the same moment
  Then exactly 1 booking is PENDING_PAYMENT
  And 99 requests receive VEHICLE_NOT_AVAILABLE
  And no request returns a 5xx error

Scenario: Retried reservation returns the original booking
  Given a customer reserved V with idempotency key K
  When the same request with key K is sent again
  Then the same booking is returned
  And only one booking exists

Scenario: Expired hold does not block
  Given a PENDING_PAYMENT booking whose hold expired 1 second ago and has not been processed by the expiry job
  When another customer reserves the same vehicle and period
  Then the new reservation succeeds
  And the old booking becomes EXPIRED
```

## E5. Payments and refunds

```gherkin
Scenario: Duplicate webhook is processed once
  Given a payment in PROCESSING
  When the provider sends the same success webhook twice
  Then the payment is SUCCEEDED once
  And exactly one PaymentSucceeded event is published
  And the booking is CONFIRMED once

Scenario: Invalid webhook signature is rejected
  When a webhook arrives with a wrong signature or a timestamp older than 5 minutes
  Then it is rejected with 400
  And no state changes

Scenario: Late success with the vehicle still free
  Given a booking that EXPIRED while its payment was PROCESSING
  And the vehicle is still free for that period
  And pickup is more than 2 hours away
  And the customer has no other booking for that period
  When the payment succeeds
  Then the booking becomes CONFIRMED with reason LATE_PAYMENT

Scenario: Late success with the vehicle taken
  Given a booking that EXPIRED while its payment was PROCESSING
  And another customer has since booked the vehicle for that period
  When the payment succeeds
  Then a full refund is issued
  And the customer is emailed that the car is no longer available

Scenario: Broker outage does not lose confirmations
  Given the broker is down
  When a payment succeeds
  Then the payment is SUCCEEDED in the payment database
  And when the broker recovers the booking becomes CONFIRMED without manual steps

Scenario: Cancellation refund follows the policy
  Given a CONFIRMED booking with total 200.00 and pickup in 30 hours
  When the customer cancels
  Then the refund is 100.00

Scenario: No second attempt while one is in progress
  Given a payment attempt for booking B is PROCESSING after a provider timeout
  When the customer submits another payment for B
  Then it is refused with PAYMENT_IN_PROGRESS
  And no new charge is created

Scenario: Duplicate charge is refunded automatically
  Given booking B has two SUCCEEDED charges
  When reconciliation runs
  Then the second charge is refunded in full
  And running reconciliation again creates no further refund

Scenario: Reconciliation leaves a 0% cancellation alone
  Given a CONFIRMED booking cancelled 10 hours before pickup with a recorded refund of 0
  When reconciliation runs
  Then the payment counts as settled
  And no refund is issued
```

## E6. Notifications

```gherkin
Scenario: Notification failure does not affect the booking
  Given the email provider is unavailable
  When a booking is confirmed
  Then the booking stays CONFIRMED
  And the confirmation email is sent once after the provider recovers

Scenario: Duplicate event sends one email
  When the same BookingConfirmed event is delivered twice
  Then one confirmation email is sent
```

## E8. Operator dashboard

```gherkin
Scenario: Staff see only their locations
  Given staff member S is assigned to location L1 only
  When S opens the today view
  Then only pickups and returns at L1 are shown

Scenario: Pickup outside the window is refused
  Given a CONFIRMED booking with pickup at 14:00
  When staff try to record pickup at 12:30
  Then the action is refused with the earliest allowed time 13:00
```

## E9. Admin dashboard

```gherkin
Scenario: Booking timeline shows the whole story
  Given a booking that was created, paid after one declined attempt, confirmed and cancelled with a refund
  When an admin opens its timeline
  Then it shows, in order: hold created, attempt declined, attempt succeeded, confirmed, confirmation email sent, cancelled, refund processed, refund email sent
  And each entry shows the correlation ID

Scenario: The last Super admin cannot be removed
  Given only one active admin in the Super admin group
  When anyone tries to remove that admin's Super admin group or admin role
  Then the request is refused
```
