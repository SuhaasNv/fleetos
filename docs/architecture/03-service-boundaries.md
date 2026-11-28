# Service Boundaries, Data Ownership and Communication

| | |
|---|---|
| Status | Draft v0.1 (Sprint 2) |
| Last updated | 2026-11-28 |
| Related | [Containers](02-containers.md) · [Glossary](../product/07-glossary.md) · [Business workflows](../requirements/business-workflows.md) · [ADRs](../adr/README.md) |

## 1. How the boundaries were drawn

Domain-Driven Design splits a system by **business capability**, not by technical layer. Each *bounded context* has one model, one vocabulary (the [glossary](../product/07-glossary.md)) and one team (here, one owner hat). The test for a good boundary: *could this service change its database, release on its own day and stay mostly up while another service is down?* Where the answer was no, the boundary moved.

Two boundary decisions came from the Sprint 1 design review:
- **Booking owns every calendar block**, maintenance included, so that "is this car free?" is answered in one database transaction (RULE-07, RULE-33).
- **Payment never decides booking state, and Booking never moves money.** They agree through events and reconciliation (RULE-08, RULE-43).

## 2. Bounded contexts

| Context (service) | Core question it answers | Aggregates (consistency units) | Must never |
|---|---|---|---|
| **Identity** | Who is this, and what may they do? | User (credentials, MFA, roles, groups), Session (refresh-token family), Invitation, AuditRecord (store) | Know about bookings, money or vehicles |
| **Fleet** | What vehicles exist, where, at what rate, in what condition? | Operator, Location, Vehicle (with photos, rate, status), Category, MaintenanceWindow (details) | Decide availability for dates; touch bookings or payments |
| **Booking** | Can this car be rented for these dates, at what price, and what happened to this rental? | Booking (with quote, policy snapshot, state history), CalendarBlock (bookings and maintenance), Review, VehicleCopy (read model) | Move money; call the payment provider |
| **Payment** | Has money moved, how much, and is it settled? | Payment (with attempts), Refund, WebhookEvent, ReconciliationRun | Change a booking's state directly |
| **Notification** | Who must be told what, and did it get there? | Notification (with delivery attempts), Template | Fail or roll back anything outside itself |
| **Assistant** | How can this user get their task done faster? | Conversation, Message, ToolCall, Feedback | Hold rights the user doesn't have; write anything without the user's confirmation |

The API gateway is not a context: it routes and protects, and owns no business data.

## 3. Data ownership

Every piece of data has exactly one owner. Other services may keep a **copy** for reading, updated by events, but never write the original.

| Data | Owner | Copies (read-only, by events) | Why the copy exists |
|---|---|---|---|
| Users, credentials, roles, sessions | Identity | Gateway: revoked session IDs in Redis | Fast revocation check on admin and operator calls (FR-IAM-013) |
| User contact details (email, phone) | Identity | None. Notification asks Identity when it sends | Keeps personal data out of events and other stores (NFR-PRIV-003) |
| Operators, locations, vehicles, rates, photos | Fleet | Booking: vehicle copy (name, specs, rate, status, location, operator, photo URL) | Search and quotes must work when Fleet is down (F-10) and without a synchronous call per result |
| Maintenance details (type, note) | Fleet | | |
| Calendar blocks (bookings, maintenance time ranges) | Booking | | One constraint prevents every overlap (FR-BKG-004) |
| Bookings, quotes, policy snapshots, reviews | Booking | Payment: amount and status needed to take payment; Notification: what to put in the email (by event payload, IDs and amounts only) | Payment can start without a synchronous call in the normal path |
| Payments, attempts, refunds | Payment | Booking: payment status on the booking timeline | Admin timeline (FR-ADM-007) |
| Notifications and delivery status | Notification | Booking: "email sent" entries on the timeline | Admin timeline |
| Audit records | Identity (central store) | | Each service emits audit events; one place to search (FR-ADM-010) |
| Conversations | Assistant | | |

## 4. Communication rules

**Synchronous (HTTP) only when the caller cannot continue without the answer.** Allowed calls, the complete list:

| Caller | Callee | Why it must be synchronous | Failure behaviour |
|---|---|---|---|
| Gateway | Any service | Serving the user's request | 503 with problem details; circuit breaker per upstream |
| Fleet | Booking: create, change or remove a maintenance block | The operator needs to know at once whether the window conflicts with bookings (RULE-33) | Fleet rejects the change with "try again"; nothing half-saved |
| Payment | Booking: get payable booking | Only when the customer pays before Payment has processed `BookingCreated` (milliseconds of event lag) | Retry once, then "please try again" |
| Notification | Identity: get contact details | Personal data is not in events | Retry with backoff; the notification waits, nothing else is affected |
| Assistant | Gateway (with the user's token) | Tools act as the user | Tool error shown; assistant offers a person |
| Admin dashboard | Each service's admin search endpoint, in parallel | Global search (FR-ADM-026) composed in the browser, no extra service | Results from healthy services shown; failures marked |

Every call has a timeout and a circuit breaker (NFR-REL-004, 005), and no user request crosses more than two synchronous hops after the gateway (NFR-REL-006; the assistant's tool calls are the documented exception).

**Asynchronous (events through Redpanda) for facts other contexts react to.** Published through each service's transactional outbox (ADR-0006), consumed idempotently.

| Producer | Events | Consumers |
|---|---|---|
| Identity | UserRegistered, EmailVerified, UserSuspended, AccountDeleted | Booking (pending-limit and suspension checks), Notification, all services holding user references (anonymisation) |
| Fleet | OperatorOnboarded, OperatorSuspended, LocationChanged, VehicleCreated, VehicleUpdated, VehicleRetired, VehicleStatusChanged | Booking (vehicle copy), Notification |
| Booking | BookingCreated, BookingConfirmed, ReservationExpired, BookingPaymentFailed, BookingCancelled (with refund due), BookingStarted, BookingCompleted, ReviewSubmitted | Payment, Notification, Identity (audit) |
| Payment | PaymentInitiated, PaymentSucceeded, PaymentFailed, RefundProcessed, RefundFailed | Booking, Notification |
| Notification | NotificationSent, NotificationFailed | Booking (timeline) |
| Every service | AuditRecorded | Identity (audit store) |

## 5. Context map

```mermaid
flowchart LR
    ID[Identity]
    FL[Fleet]
    BK[Booking]
    PY[Payment]
    NT[Notification]
    AS[Assistant]
    PSP[Payment provider]
    LLM[Claude API]

    FL -- "events: published language<br/>sync: maintenance blocks" --> BK
    BK -- "events: published language" --> PY
    PY -- "events: published language" --> BK
    BK -- events --> NT
    PY -- events --> NT
    ID -- "contact lookup (sync)" --> NT
    PY -- "anti-corruption layer<br/>(provider adapter)" --> PSP
    AS -- "conformist: uses public APIs as any client" --> BK
    AS -- "anti-corruption layer<br/>(model client)" --> LLM
```

- **Published language**: versioned event schemas in `packages/event-contracts`; producers own their schemas (delivery strategy 3.3).
- **Anti-corruption layer**: the payment provider adapter translates provider concepts (charges, intents, webhooks) into FleetOS payments, so swapping the simulator for a real provider touches only the adapter.
- **Conformist**: the assistant uses the same public APIs as the frontends; it gets no special back door.

## 6. Decisions made here

| Topic | Decision | Alternatives considered |
|---|---|---|
| Reviews | Owned by **Booking**, which knows who completed a rental (RULE-35) and serves ratings in search | Fleet (would need booking history); a reviews service (too small to justify) |
| Booking timeline for admins | A projection inside **Booking** built from its own state changes plus payment and notification events | A separate admin read service (one more deployable); joining APIs at request time (slow, breaks NFR-REL-006) |
| Operator analytics and utilisation | A projection inside **Booking** | A separate analytics store (later, if needed) |
| Central audit store | **Identity** stores AuditRecorded events from every service | Each service queried at search time (slow); a separate audit service (one more deployable) |
| Global admin search | The admin dashboard calls each service's admin search endpoint in parallel | A search service or OpenSearch (later, if the reference data set shows a need) |

These become ADRs in the second batch (A5), so the reasoning is kept with the other architecture decisions.
