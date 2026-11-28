# 0002. Six services and a gateway, split by business capability

| | |
|---|---|
| Status | Accepted (gate G2, 2026-11-28) |
| Date | 2026-11-28 |
| Requirements | C-05, Q16, NFR-DEP-001, NFR-REL-006, OBJ-1, OBJ-2 |

## Context

The brief asks for five independently deployable services (Identity, Fleet, Booking, Payment, Notification) plus an API gateway, split by business capability and not into many tiny services. The owner approved a sixth, the Assistant service (Q16). FleetOS is also a learning project whose purpose includes demonstrating distributed-systems engineering.

## Problem

How many deployable units should FleetOS have, and where do the lines fall, so that the system shows real service independence without becoming a distributed monolith that one person cannot run?

## Decision

Six services and one gateway, each owning one bounded context and one database, as described in [service boundaries](../architecture/03-service-boundaries.md):

Identity, Fleet, Booking, Payment, Notification, Assistant, plus the API gateway (routing and protection only).

Boundaries follow the questions each context answers. The two hardest consistency problems are kept *inside* one service each: availability inside Booking (one transaction, ADR-0005) and money inside Payment. Cross-service consistency (booking and payment) is handled by a saga (ADR-0007), not distributed transactions.

## Alternatives considered

| Option | Strengths | Why not |
|---|---|---|
| **Modular monolith** (one deployable, strict internal modules) | Far simpler to build, run and debug; one database transaction across modules; what most small teams should start with | The brief's goal is to demonstrate independent deployment, messaging, sagas and per-service operations. Recorded honestly: for a real start-up of this size a modular monolith would be the better business choice |
| Fewer services (merge Payment into Booking, Notification into everything) | Fewer moving parts | Loses the clearest example of a cross-service saga and of isolating failure (notifications must never break bookings) |
| More, smaller services (search, pricing, reviews, audit, admin read model as their own services) | Finer scaling | Each adds a deployable, a database and failure modes without a requirement that needs them; the brief warns against it |
| No Assistant service (assistant inside the gateway or Booking) | One less deployable | Puts AI cost, data retention and failure inside critical paths; the gateway must hold no business logic |

## Consequences

- Each service can be built, tested, versioned and deployed on its own (NFR-DEP-001).
- Data shared between contexts travels by events or by the small set of synchronous calls listed in the boundaries document.
- Local development needs Docker Compose profiles so not everything runs at once (brief section 5).
- Operating cost: six services, six databases, a broker and a gateway in each environment.

## Trade-offs

More operational and design work than a monolith, in exchange for independent deployment, failure isolation and the ability to demonstrate distributed-systems patterns honestly. The mitigation for over-splitting (risk R-06) is the two-hop limit on synchronous calls and contract tests between services.
