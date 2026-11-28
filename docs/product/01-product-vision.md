# FleetOS: Product Vision

| | |
|---|---|
| Status | Draft v0.1, awaiting owner review (Sprint 1) |
| Last updated | 2026-11-28 |
| Owner | Product Owner |
| Related | [Problem statement](02-problem-statement.md) · [Scope](06-product-scope.md) · [BRD](../requirements/business-requirements.md) · [PRD](../requirements/product-requirements.md) |

## 1. What FleetOS is

FleetOS is a vehicle rental marketplace with a fleet management back office.

- **Customers** search for a specific vehicle at a rental location for a set of dates, see the final price before they commit, pay online and manage the booking themselves.
- **Fleet operators** (rental companies) list their vehicles and locations, keep availability correct by scheduling maintenance, and run the pickup and return desk.
- **Platform administrators** onboard operators, handle refunds and disputes, and watch the health of the platform.

The product is shaped like a real commercial platform: several independent rental operators on one marketplace, with the platform taking payment on their behalf.

## 2. Vision statement

> For people who need a car for a day or a few weeks, FleetOS is a rental platform that shows real availability and the final price up front and confirms a booking within a minute. Unlike rental desks run on phone calls, enquiry forms and spreadsheets, FleetOS never confirms the same car twice for the same time and never charges a customer twice for the same booking.

The two promises at the end of that statement are the hard engineering problems of this product. Most of the architecture exists to keep them.

## 3. Honesty statement

FleetOS is a portfolio product built by one engineer. It has no real customers, operators or money.

- Business figures in these documents (fleet sizes, booking volumes, conversion rates) are **design assumptions**, not market data.
- Performance and availability figures are **targets** until a load test or chaos experiment records evidence. Results are recorded in `docs/testing/` with the date, environment and raw numbers.
- The payment provider is **simulated** until a provider's test mode is integrated. No live payments will ever be taken.
- Every claim about the system names one of four levels: *local development*, *tested staging*, *production-oriented design* or *actual production deployment*. These are never mixed up.

## 4. Business objectives

| ID | Objective | How it is measured | Target |
|---|---|---|---|
| OBJ-1 | No double bookings | Overlapping confirmed or active bookings for one vehicle, in concurrency tests and in a nightly integrity check | 0, always |
| OBJ-2 | Payment integrity | Duplicate charges; successful payments that are not settled (confirmed, or cancelled with exactly the refund its policy or decision set) | 0 duplicates kept beyond 15 minutes; 0 unsettled payments older than 15 minutes |
| OBJ-3 | Fast self-service booking | Time from first search to confirmed booking in scripted usability runs, starting signed in with a verified account (account creation excluded) | 90% of runs under 5 minutes |
| OBJ-4 | Operator efficiency | Time for an operator to list a new vehicle; screens needed to see today's pickups and returns | Under 3 minutes; 1 screen |
| OBJ-5 | Operational visibility | Time for an admin to trace one booking through booking, payment and notification records using its correlation ID | Under 2 minutes |
| OBJ-6 | Reliability evidence | NFR targets met with recorded load-test and chaos results | Recorded by Sprint 12 |
| OBJ-7 | Reviewable engineering | A reviewer who did not write the docs answers the ten walkthrough questions in the [project brief](../project/project-brief.md) from the docs and walkthrough alone | 10 of 10 within 30 minutes |

OBJ-1 and OBJ-2 are non-negotiable: a feature that weakens them does not ship.

## 5. Product principles

1. **Correct before fast.** Availability and payment state come from the system of record (PostgreSQL), not from a cache or a search index. A slightly slower booking is acceptable; a wrong one is not.
2. **The price shown is the price charged.** The quote the customer accepts is stored with the booking and never recalculated afterwards.
3. **Failures are visible and recoverable.** Every stuck or inconsistent state has a timeout, a reconciliation job or an admin action that resolves it. Nothing is left for a human to notice by chance.
4. **Operators see only their own data.** Every operator-facing request is checked against the operator that owns the record.
5. **Side effects never undo business facts.** A failed email does not cancel a paid booking.
6. **Build what a rental business needs.** Patterns and infrastructure are added when a requirement needs them, and each addition is justified in an ADR.

## 6. What success looks like at the end of Sprint 12

- A customer can register, verify their email, search, book, pay (simulated provider), receive a confirmation email, cancel and receive the refund their cancellation policy allows.
- An operator can manage vehicles, locations and maintenance, run pickups and returns, and see utilisation.
- An admin can manage operators and users, review refunds, read audit logs and see service health.
- The booking and payment saga survives the mandatory failure scenarios (see [NFRs](../requirements/non-functional-requirements.md#9-mandatory-failure-scenarios)) with recorded evidence.
- The system runs locally on Docker Compose and in dev, staging and production on DigitalOcean Kubernetes, provisioned with Terraform and deployed through Argo CD.
- Every number in the README is backed by a test report.
