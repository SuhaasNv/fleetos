# Problem Statement

| | |
|---|---|
| Status | Draft v0.1, awaiting owner review (Sprint 1) |
| Last updated | 2026-11-28 |
| Related | [Vision](01-product-vision.md) · [Personas](04-user-personas.md) · [BRD](../requirements/business-requirements.md) |

## 1. Context

Small and mid-sized rental operators (roughly 10 to 200 vehicles across one to ten locations) often run their business on a website with an enquiry form, a phone line, a shared spreadsheet or a generic calendar plugin, and sometimes also list on aggregator portals. Bookings arrive through several channels that do not share one source of truth.

> These started as design assumptions. Desk research of public Reddit threads and complaint sites (see [user pain-point research](08-user-pain-points-research.md)) supports them, but shows what goes wrong, not how often; there were no customer interviews.

## 2. Problems observed

### Customers

| ID | Problem | Effect |
|---|---|---|
| P-C1 | Availability is not real time. Many sites take a "request" and confirm hours later. | Customers book elsewhere or hold several requests at once. |
| P-C2 | The final price differs from the advertised daily rate (taxes and fees appear late). | Distrust, abandoned checkouts. |
| P-C3 | Changing or cancelling needs a phone call during office hours. | Support load for the operator, frustration for the customer. |
| P-C4 | Refund status is unclear after a cancellation. | Repeated contact, chargebacks. |

### Operators

| ID | Problem | Effect |
|---|---|---|
| P-O1 | The same car is promised to two customers because channels and spreadsheets are not in sync. | Lost revenue, compensation, reputational damage. |
| P-O2 | Maintenance is tracked separately from availability, so cars in the workshop get booked. | Last-minute cancellations. |
| P-O3 | Payments are matched to bookings by hand. | Errors, slow refunds, missed charges. |
| P-O4 | No view of utilisation. | Idle cars that cost money, no evidence for fleet sizing. |

### Platform

| ID | Problem | Effect |
|---|---|---|
| P-P1 | Payment and booking records can disagree (paid but not confirmed, confirmed but not paid). | Customer harm and manual clean-up. |
| P-P2 | No trail of who changed what. | Disputes cannot be settled; security incidents cannot be investigated. |
| P-P3 | Operators must not see or change each other's data. | Data leaks between competing businesses. |

## 3. Problem statement

> Small and mid-sized vehicle rental operators lack a single, trustworthy system for availability, booking and payment. Because bookings, maintenance and payments live in separate tools, cars are double-booked or booked while unavailable, prices change at checkout, and payments are reconciled by hand. Customers lose trust and operators lose revenue and time.
>
> FleetOS solves this when a customer can see real availability and a fixed final price, book and pay in one sitting, and manage the booking themselves; when an operator's fleet, maintenance and bookings share one source of truth; and when every payment provably ends in either a confirmed booking or a refund.

## 4. Root causes

| Symptom | Root cause | What FleetOS does about it |
|---|---|---|
| Double bookings | No single authority for "is this car free for these dates", no locking | One booking service owns availability; the database rejects overlapping bookings |
| Booked while in maintenance | Maintenance not part of availability | Maintenance windows block availability |
| Price changes at checkout | Price calculated in several places | One pricing rule, quote stored with the booking |
| Paid but not confirmed | Payment and booking updated in separate steps with no recovery | Events published reliably (outbox), saga with timeouts and compensation, reconciliation job |
| Manual reconciliation | No shared identifiers between payment and booking | Every payment carries its booking ID and an idempotency key |
| Cross-operator data exposure | Authorisation by role only, not by ownership | Resource-level authorisation on every operator request |

## 5. Why this is a hard engineering problem

The user-facing feature set looks like a CRUD application. The difficulty is underneath it:

1. **Concurrency.** Many customers may try to book the same car for overlapping dates at the same moment. Exactly one may win, and the loser must get a clear answer quickly.
2. **Distributed consistency.** Booking and payment live in separate services with separate databases, so they cannot share one database transaction. The system has to reach a consistent end state through events, retries, timeouts and compensation.
3. **External uncertainty.** A payment provider can time out, answer late, or send the same webhook twice. A payment can succeed after the booking hold has expired.
4. **Isolation between tenants.** Competing operators share the platform.

These four problems are the reason FleetOS is designed as a small set of services with clear ownership rather than as one large CRUD app. The trade-off (more moving parts in exchange for independent ownership and deployment) is recorded in the Sprint 2 ADRs.

## 6. Build or buy

For a real rental business, buying an existing rental management product would usually be cheaper than building one. FleetOS is built because the engineering is the point of the project: it demonstrates how to solve the problems above correctly and how to operate the result.
