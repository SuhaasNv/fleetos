# Event Contracts

| | |
|---|---|
| Status | Draft v0.1 (Sprint 2) |
| Last updated | 2026-11-28 |
| Related | [ADR-0008](../adr/0008-redpanda-and-event-contracts.md) · [ADR-0006](../adr/0006-transactional-outbox-and-idempotent-consumers.md) · [Service boundaries](03-service-boundaries.md) · [Delivery strategy 3.3](../engineering/delivery-strategy.md#33-event-versioning) |

Every event uses the envelope from ADR-0008 (`eventId`, `eventType`, `eventVersion`, `aggregateType`, `aggregateId`, `occurredAt`, `correlationId`, `causationId`, `producer`, `payload`). This page lists the **payloads**. Rules:

- Payloads carry IDs, states, times and money; **never names, emails, phone numbers or card data** (NFR-PRIV-003).
- Money is `{ "amountMinor": int, "currency": "SGD" }`; times are UTC ISO 8601.
- Within a version only optional fields are added. Anything else is a new version published alongside the old one.
- Partition key is `aggregateId`, so all events for one booking or payment arrive in order on one partition. Consumers still check state, because a retry can deliver an older event after a newer one.

## 1. Catalogue (version 1)

### Identity → `identity.user.v1`

| Event | Payload | Consumers | Requirements |
|---|---|---|---|
| UserRegistered | `userId`, `roles` | Notification (welcome and verification from Sprint 7) | FR-IAM-001 |
| EmailVerified | `userId` | Booking (may book) | RULE-15 |
| UserSuspended | `userId`, `reasonCode` | Booking (block new holds), Assistant | FR-IAM-013 |
| AccountDeleted | `userId` | All services holding user references (anonymise) | RULE-40, NFR-PRIV-003 |

### Fleet → `fleet.vehicle.v1`, `fleet.operator.v1`

| Event | Payload | Consumers | Requirements |
|---|---|---|---|
| VehicleCreated / VehicleUpdated | `vehicleId`, `operatorId`, `locationId`, `category`, `name`, `specs`, `dailyRate`, `operationalStatus`, `listed`, `coverPhotoUrl`, `version` | Booking (vehicle copy; ignores versions older than the one it holds) | FR-FLT-017 |
| VehicleRetired | `vehicleId`, `retiredAt` | Booking | RULE-32 |
| OperatorOnboarded / OperatorSuspended | `operatorId`, `status`, `turnaroundMinutes` | Booking, Notification | FR-ADM-004, 005 |
| LocationChanged | `locationId`, `operatorId`, `timezone`, `active` | Booking | FR-FLT-008 |
| MaintenanceScheduled / MaintenanceCancelled | `vehicleId`, `maintenanceId`, `startsAt`, `endsAt` | Booking (bookable hours for utilisation; the block itself was created synchronously) | FR-FLT-014, FR-OPS-005 |

### Booking → `booking.booking.v1`

| Event | Payload | Consumers | Requirements |
|---|---|---|---|
| BookingCreated | `bookingId`, `reference`, `customerId`, `operatorId`, `vehicleId`, `pickupAt`, `returnAt`, `holdExpiresAt`, `total` | Payment (payable), Identity (audit) | FR-BKG-001 |
| BookingConfirmed | `bookingId`, `paymentId`, `confirmedVia` (`PAYMENT`, `LATE_PAYMENT`) | Notification (confirmation email), Payment (status) | FR-BKG-006, RULE-08 |
| ReservationExpired | `bookingId`, `expiredAt`, `paymentInProgress` | Payment (stop retries), Notification (optional email) | FR-BKG-005 |
| BookingPaymentFailed | `bookingId`, `attempts` | Notification | FR-BKG-007 |
| BookingCancelled | `bookingId`, `cancelledBy` (`CUSTOMER`, `OPERATOR`, `PLATFORM`, `NO_SHOW`, `SYSTEM`), `refundDue`, `policyTier`, `reasonCode` | **Payment (issues the refund; refund source = this event's booking and cancellation)**, Notification | FR-BKG-010 to 012, RULE-22 to 25 |
| LateConfirmationRejected | `bookingId`, `paymentId`, `reason` (`VEHICLE_TAKEN`, `PICKUP_TOO_SOON`, `CUSTOMER_REBOOKED`) | **Payment (full refund, source = LATE_PAYMENT)**, Notification | RULE-08 |
| BookingStarted / BookingCompleted | `bookingId`, `at`, `late` | Notification (review invitation), analytics projection | FR-BKG-016, 017 |
| ReviewSubmitted | `bookingId`, `vehicleId`, `rating` | Booking (rating projection) | FR-REV-001 |

### Payment → `payment.payment.v1`

| Event | Payload | Consumers | Requirements |
|---|---|---|---|
| PaymentInitiated | `paymentId`, `attemptId`, `bookingId`, `attemptNo`, `amount` | Booking (timeline) | FR-PAY-001 |
| PaymentSucceeded | `paymentId`, `attemptId`, `bookingId`, `amount`, `succeededAt` | **Booking (confirm or apply RULE-08)**, Notification (receipt) | FR-PAY-006 |
| PaymentFailed | `paymentId`, `attemptId`, `bookingId`, `attemptNo`, `failureCode` | Booking (attempt count), Notification | FR-BKG-007 |
| RefundProcessed | `refundId`, `paymentId`, `bookingId`, `amount`, `sourceType` | Booking (refund status, timeline), Notification | FR-PAY-008, FR-PAY-016 |
| RefundFailed | `refundId`, `paymentId`, `bookingId`, `attempts`, `lastError` | Booking (shows "refund delayed"), admin queue | FR-PAY-008 |

### Notification → `notification.notification.v1`

| Event | Payload | Consumers |
|---|---|---|
| NotificationSent / NotificationFailed | `notificationId`, `bookingId`, `templateKey`, `status` | Booking (timeline) |

### All services → `audit.record.v1`

| Event | Payload | Consumers |
|---|---|---|
| AuditRecorded | `service`, `actorId`, `actorType`, `adminGroup`, `action`, `resourceType`, `resourceId`, `reason`, `changes` (field names, non-personal values), `ipPrefix`, `retentionClass` | Identity (audit store) |

## 2. Example schemas

Each schema lives in `packages/event-contracts/<context>/<EventType>.v<N>.json` and validates the `payload`.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://fleetos.dev/events/booking/BookingCreated.v1.json",
  "title": "BookingCreated v1 payload",
  "type": "object",
  "required": ["bookingId", "reference", "customerId", "operatorId", "vehicleId", "pickupAt", "returnAt", "holdExpiresAt", "total"],
  "additionalProperties": true,
  "properties": {
    "bookingId": { "type": "string", "format": "uuid" },
    "reference": { "type": "string", "pattern": "^FL-[0-9A-Z]{6}$" },
    "customerId": { "type": "string", "format": "uuid" },
    "operatorId": { "type": "string", "format": "uuid" },
    "vehicleId": { "type": "string", "format": "uuid" },
    "pickupAt": { "type": "string", "format": "date-time" },
    "returnAt": { "type": "string", "format": "date-time" },
    "holdExpiresAt": { "type": "string", "format": "date-time" },
    "total": { "$ref": "../common/Money.v1.json" }
  }
}
```

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://fleetos.dev/events/payment/PaymentSucceeded.v1.json",
  "title": "PaymentSucceeded v1 payload",
  "type": "object",
  "required": ["paymentId", "attemptId", "bookingId", "amount", "succeededAt"],
  "additionalProperties": true,
  "properties": {
    "paymentId": { "type": "string", "format": "uuid" },
    "attemptId": { "type": "string", "format": "uuid" },
    "bookingId": { "type": "string", "format": "uuid" },
    "amount": { "$ref": "../common/Money.v1.json" },
    "succeededAt": { "type": "string", "format": "date-time" }
  }
}
```

`additionalProperties: true` is deliberate: consumers are tolerant readers, so producers can add optional fields without breaking them.

## 3. Consumer obligations

| Obligation | How |
|---|---|
| Process each event once | Inbox row keyed by `eventId`, written in the same transaction as the effect (ADR-0006) |
| Survive out-of-order delivery | Act on state, not on arrival order: `PaymentSucceeded` for a booking already `CONFIRMED` is a no-op; `VehicleUpdated` with an older `version` is ignored |
| Survive poison messages | Retry with backoff (1, 2, 4, 8, 16 s), then the consumer's DLQ topic and an alert; replay from the admin DLQ screen (FR-ADM-014) |
| Never fail the producer | Consumers are independent; a slow or broken consumer only grows its own lag |
| Trace | Continue the trace from `correlationId` and set `causationId` on any event it emits |
