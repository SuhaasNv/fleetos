# Business Rules

| | |
|---|---|
| Status | Draft v0.1, awaiting owner review (Sprint 1) |
| Last updated | 2026-11-28 |
| Related | [Glossary](../product/07-glossary.md) · [Functional requirements](functional-requirements.md) · [Business workflows](business-workflows.md) |

Business rules are the policies the system enforces regardless of screen or API. They are kept apart from functional requirements because they change for business reasons (a new cancellation policy) without changing what the system does. Values marked *configurable* live in configuration, not code, so changing them needs no release.

Values were reviewed by the owner on 2026-11-28; rules marked *confirmed* were explicitly decided.

## Rental period

| ID | Rule | Value |
|---|---|---|
| RULE-01 | A rental starts and ends at the same location (round trip). | |
| RULE-02 | The rental period is half-open: `[pickup, return)`. A rental ending at 10:00 and one starting at 10:00 do not overlap (before the turnaround buffer is applied). | |
| RULE-03 | Minimum rental 24 hours; maximum 30 days. | configurable |
| RULE-04 | Pickup at least 2 hours from now and at most 180 days ahead. | configurable |
| RULE-05 | Pickup and return times fall within the location's opening hours. | *Should* |
| RULE-06 | Times are entered and shown in the location's local time (IANA timezone) and stored in UTC. Daylight-saving changes are handled by the timezone database, never by fixed offsets. | |

## Availability

| ID | Rule | Value |
|---|---|---|
| RULE-07 | A vehicle is available for a rental period only if (a) its operational status is `ACTIVE`, (b) it is listed, (c) its operator and location are active, (d) no maintenance window overlaps the period, and (e) no blocking booking overlaps the period extended by the turnaround buffer. (d) and (e) are checked in Booking's database in the same transaction that creates the hold, because Booking owns every calendar block (bookings and maintenance). (a) to (c) are copies kept current by events from Fleet; a hold created in the seconds before such a change arrives stands, and the operator either honours it or cancels it with a full refund (RULE-24). | |
| RULE-08 | **Late payment success.** If a payment succeeds after its booking has expired or failed, the booking is confirmed only if all of these hold: the vehicle is still available for the same period, pickup is still at least RULE-04's lead time away, and the customer has no other blocking booking overlapping that period (they may already have booked another car). Otherwise the payment is refunded in full automatically and the customer is told. A successful payment never ends unsettled (see *settled payment* in the glossary). | |
| RULE-09 | Turnaround buffer after each rental. | 2 hours default, 0 to 24 hours per operator, configurable |
| RULE-10 | A blocking booking is `PENDING_PAYMENT` with an unexpired hold, `CONFIRMED`, or `ACTIVE`. An expired hold never prevents another customer from booking, even if the expiry job has not run yet: the hold transaction first marks overlapping holds whose expiry has passed as `EXPIRED`, then inserts the new hold, so the database constraint never sees a stale hold. | |

## Holds and payment

| ID | Rule | Value |
|---|---|---|
| RULE-11 | A hold lasts 15 minutes from booking creation. Confirmed by the owner. | configurable |
| RULE-12 | A customer may have at most 2 bookings in `PENDING_PAYMENT` at once, and at most 5 holds may be created per IP address or device per hour, to stop anyone blocking many cars with throwaway accounts. | configurable |
| RULE-13 | Up to 3 payment attempts per booking within the hold. After the third failure the booking becomes `PAYMENT_FAILED` and the hold is released. Only one attempt per booking may be in progress: a new attempt is refused while an earlier one is `PROCESSING`. At most 10 attempts per customer per day across all bookings (card-testing protection). | configurable |
| RULE-14 | The amount charged equals the quote total stored on the booking. A rate change after the hold is created never changes the booking's price. | |
| RULE-15 | Only email-verified customers can create bookings. Guests and unverified users can search and see prices. | |
| RULE-16 | At booking, the customer declares they are at least 21 and hold a valid driving licence. Staff check documents at pickup. | age configurable |

## Pricing

| ID | Rule | Value |
|---|---|---|
| RULE-17 | Charged days are counted on the location's local calendar: each period from a local clock time to the same clock time the next day is one day, and any time beyond whole days counts as one more day. Friday 10:00 to Saturday 10:00 is 1 day even across a daylight-saving change; Friday 10:00 to Saturday 10:01 is 2 days. | |
| RULE-18 | Subtotal = charged days × daily rate. Discount = 0 in Release 1. Tax = (subtotal − discount) × tax rate, rounded half-up to the currency's minor unit. Total = subtotal − discount + tax. | |
| RULE-19 | One currency and one tax rate per deployment. SGD with 9% GST (confirmed by the owner). | configurable |
| RULE-20 | All money is stored and calculated as integers in minor units (cents). Never floating point. | |

## Cancellation and refunds

| ID | Rule | Value |
|---|---|---|
| RULE-21 | Customer cancels a `PENDING_PAYMENT` booking: no charge, hold released. | |
| RULE-22 | Customer cancels a `CONFIRMED` booking. Refund by time before pickup: 48 hours or more: 100%; at least 24 but under 48 hours: 50%; under 24 hours: 0%. Exception: cancelling within 30 minutes of confirmation refunds 100% if pickup has not started. The policy version in force when the hold was created is stored on the booking and is the one applied, so a later policy change never affects existing bookings. Confirmed by the owner. | configurable, platform-wide in Release 1 |
| RULE-23 | A booking cannot be cancelled by the customer after pickup (`ACTIVE`). | |
| RULE-24 | Operator cancels a `CONFIRMED` booking: 100% refund, reason required, customer notified. | |
| RULE-25 | No-show: the pickup grace period is 3 hours after the planned pickup time. After it, staff may mark a no-show. If a `CONFIRMED` booking is neither picked up nor marked within 24 hours of the planned pickup, the system marks it a no-show. Refund 0%. A customer who cannot show a valid licence or ID at pickup is recorded as a no-show. | configurable |
| RULE-26 | The sum of refunds for a payment never exceeds the amount captured. | invariant |
| RULE-27 | A customer may request a refund review for a `CANCELLED` or `COMPLETED` booking within 30 days, one open request per booking. An admin decides. | |

## Pickup and return

| ID | Rule | Value |
|---|---|---|
| RULE-28 | Pickup can be recorded from 1 hour before the planned pickup until the end of the grace period. | configurable |
| RULE-29 | Return can be recorded at any time while `ACTIVE`. A return after the planned time is flagged late; no fee in Release 1. If the late car threatens the vehicle's next booking, RULE-44 applies. | |

## Fleet

| ID | Rule | Value |
|---|---|---|
| RULE-30 | A registration number is unique across the platform. | |
| RULE-31 | A vehicle can be listed only with all required fields and at least one photo. | |
| RULE-32 | A vehicle with booking history is never hard-deleted; it is retired. Retiring stops new bookings; existing bookings continue unless the operator cancels them. | |
| RULE-33 | A maintenance window or `IN_MAINTENANCE` status that overlaps a blocking booking is rejected. The operator must first move the window or cancel the booking (full refund). The check happens in Booking, which owns all calendar blocks: Fleet asks Booking to create the block synchronously and saves the maintenance details only if Booking accepted it. | |
| RULE-34 | A vehicle can move between locations of the same operator only if it has no future blocking bookings. | |

## Reviews

| ID | Rule | Value |
|---|---|---|
| RULE-35 | Only the customer of a `COMPLETED` booking may review it, once, within 30 days of return. Rating 1 to 5, text up to 1,000 characters. | |
| RULE-36 | A vehicle's rating is the mean of its visible reviews, shown with the count. Hidden reviews are excluded. | |

## Accounts and data

| ID | Rule | Value |
|---|---|---|
| RULE-37 | Email verification links are single-use and valid for 24 hours. | configurable |
| RULE-38 | Password reset links are single-use and valid for 30 minutes. A reset signs the user out everywhere. | configurable |
| RULE-39 | Staff invitations are valid for 72 hours. | configurable |
| RULE-40 | Booking and payment records are kept 7 years for financial record keeping. When a customer deletes their account, personal data is anonymised and these records are kept without it. Confirmed by the owner. | |
| RULE-42 | **No charges beyond the quote.** In Release 1 nothing is added to a booking's price after it is confirmed: no counter upsells, fees, extras or post-rental charges. The confirmation states what is included. (From user research UP-1 and UP-6.) | invariant |
| RULE-43 | Each refund has a source (customer cancellation, operator or admin cancellation, late payment, refund review decision, manual refund, duplicate charge) and at most one refund exists per source, enforced with an idempotency key built from the source. Event handling, provider polling and reconciliation can all request the same refund safely. | invariant |
| RULE-44 | **Overrun conflict.** When an `ACTIVE` booking passes its planned return and the same vehicle's next booking starts within the turnaround buffer plus 2 hours, the operator is alerted and must confirm the car will be ready, offer a replacement (FR-BKG-022) or cancel the next booking with a full refund. The next customer is told before their pickup. | configurable margin |
| RULE-41 | There is always at least one active platform admin in the Super admin group. An admin cannot remove their own admin role or groups. | invariant |
