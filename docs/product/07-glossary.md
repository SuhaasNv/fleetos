# Glossary (Ubiquitous Language)

| | |
|---|---|
| Status | Draft v0.1, awaiting owner review (Sprint 1) |
| Last updated | 2026-11-28 |
| Related | [Business rules](../requirements/business-rules.md) · [Business workflows](../requirements/business-workflows.md) |

In Domain-Driven Design the *ubiquitous language* is the shared vocabulary used in conversations, documents and code. If a word means two things, the code will eventually mix them up. Each term below has one meaning and one owning context. The owning context is a first guess at the service boundary; Sprint 2 confirms it.

| Term | Meaning | Owner | Not to be confused with |
|---|---|---|---|
| **Customer** | A person with a `CUSTOMER` role who rents vehicles | Identity | Operator staff, who also have accounts |
| **Operator** | A rental company on the platform. Owns vehicles, locations, rates and staff | Fleet | A user with an operator role |
| **Location** | A branch of an operator where vehicles are picked up and returned. Has address, coordinates, opening hours and an IANA timezone | Fleet | A city (search uses city or coordinates to find locations) |
| **Vehicle** | One physical car, identified by its registration number. The unit that is booked | Fleet | Category, model |
| **Category** | A platform-wide grouping such as Compact, SUV, Van. Used for search | Fleet | Vehicle class in large rental chains, where you book the class |
| **Operational status** | `ACTIVE`, `IN_MAINTENANCE` or `RETIRED`; whether a vehicle can be offered at all | Fleet | Availability for specific dates |
| **Maintenance window** | A time range when a vehicle is unavailable for service or repair. Fleet keeps the details (type, notes); the time range itself is a calendar block owned by Booking | Fleet (details), Booking (block) | Operational status |
| **Calendar block** | Any time range that makes a vehicle unavailable: a blocking booking (with its turnaround buffer) or a maintenance window. All blocks live in Booking's database so one constraint can prevent overlaps | Booking | |
| **Daily rate** | The operator's price for one charged day of a vehicle | Fleet (master data) | The quoted price of a booking |
| **Rental period** | Pickup time to return time, in the location's local time, stored in UTC. Treated as a half-open range: `[pickup, return)` | Booking | Charged days |
| **Charged days** | Rental period rounded up to whole 24-hour periods | Booking | Calendar days |
| **Turnaround buffer** | Time after a return during which the vehicle is cleaned and cannot start a new rental. Default 2 hours | Booking (configured per operator in Fleet) | Maintenance window |
| **Availability** | Whether a vehicle can be booked for a rental period: operational status is `ACTIVE`, no maintenance window overlaps, and no blocking booking overlaps (including the turnaround buffer) | Booking | Operational status |
| **Quote** | The price calculated for a vehicle and rental period: charged days × daily rate, discount, tax, total. Stored on the booking when the hold is created | Booking | Payment amount (which must equal the quote total) |
| **Booking** | A customer's request to rent one vehicle for one rental period, and its lifecycle from hold to completion. The central aggregate | Booking | Payment |
| **Hold** (reservation hold) | The 15-minute claim on a vehicle while a booking is `PENDING_PAYMENT`. In this project "reservation" always means the hold, never the booking itself | Booking | Booking |
| **Blocking booking** | A booking that makes the vehicle unavailable: `PENDING_PAYMENT` with an unexpired hold, `CONFIRMED` or `ACTIVE` | Booking | |
| **Booking reference** | Short, human-readable code shown to customers and staff (for example `FL-7K3Q9P`). Not guessable in sequence | Booking | Internal booking ID (UUID) |
| **Pickup** | Handover of the vehicle to the customer; moves the booking to `ACTIVE` | Booking | Pickup time (planned) |
| **Return** | Vehicle handed back; moves the booking to `COMPLETED` | Booking | Return time (planned) |
| **No-show** | Customer did not pick up within the grace period; booking is cancelled with reason `NO_SHOW` | Booking | Customer cancellation |
| **Cancellation policy** | Rules that set the refund for a customer cancellation, by time before pickup | Booking | Refund review |
| **Payment** | One charge for one booking, with its attempts and final status | Payment | Booking |
| **Payment attempt** | One try to charge the customer for a payment. Up to 3 attempts per booking | Payment | Retry of a technical call |
| **Refund** | Money returned for a payment, full or partial | Payment | Cancellation |
| **Refund review** (refund request) | A customer's request for a refund outside the policy, decided by an admin | Payment | Automatic refund from a cancellation |
| **Idempotency key** | A client-chosen key that makes repeating the same request safe: the second request returns the first result | Every write API | Request ID / correlation ID |
| **Webhook** | A callback from the payment provider telling FleetOS a payment's result | Payment | |
| **Settled payment** | A successful payment whose booking is `CONFIRMED`, `ACTIVE` or `COMPLETED`, or is `CANCELLED`/`EXPIRED`/`PAYMENT_FAILED` with refunds that add up to exactly the amount its policy or decision set (which can be 0%, 50% or 100%) | Payment and Booking | Refunded payment |
| **Reconciliation** | A scheduled check that compares booking and payment states and fixes or reports mismatches | Payment and Booking | Retry |
| **Domain event** | A fact that happened in one context, published for others (for example `PaymentSucceeded`) | Owning context | Command (a request to do something) |
| **Saga** | A business process spanning services, made of local steps and compensating steps when something fails (book, pay, confirm or release) | Booking (orchestrator) | Database transaction |
| **Outbox** | A table where a service writes events in the same transaction as its state change, so events are never lost or published for changes that rolled back | Each publishing service | Message broker |
| **Correlation ID** | An ID that follows one user action across every service, event and log line | Gateway (creates it) | Causation ID (the event that directly caused this one) |
| **Audit log** | Append-only record of privileged or security-relevant actions: who, what, when, before and after | Each service writes; admin reads | Application logs |
| **Utilisation** | Booked vehicle-hours ÷ bookable vehicle-hours over a period (see [success metrics](../requirements/success-metrics.md#3-business-kpis-simulated)) | Booking (analytics projection) | Booking count |

## Words we avoid

| Avoid | Use instead | Why |
|---|---|---|
| "Reservation" for a booking | Booking; "hold" for the temporary claim | Two meanings in common speech |
| "Order" | Booking | There is no shopping cart |
| "Car" in code | Vehicle | Vans and others are vehicles too |
| "Available" for operational status | Active | Availability depends on dates |
| "Encrypt the password" | Hash the password (Argon2id) | Hashing is one-way; encryption is reversible with a key |
