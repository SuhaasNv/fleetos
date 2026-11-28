# System Context (C4 Level 1)

| | |
|---|---|
| Status | Draft v0.1 (Sprint 2) |
| Last updated | 2026-11-28 |
| Related | [Containers](02-containers.md) · [Service boundaries](03-service-boundaries.md) · [Stakeholders](../product/03-stakeholders.md) |

## What a context diagram is for

The C4 model describes software at four zoom levels: **context** (the system and the world around it), **containers** (the deployable pieces), **components** (the parts inside one container) and **code**. The context level answers one question: *who and what does FleetOS talk to?* It deliberately hides everything inside the box, so that people, external systems and trust boundaries are visible at a glance.

## Diagram

```mermaid
flowchart TB
    C([Customer<br/><i>person</i><br/>searches, books, pays, cancels])
    OA([Operator admin<br/><i>person</i><br/>manages fleet, rates, staff])
    OS([Operator staff<br/><i>person</i><br/>pickups, returns, no-shows])
    PA([Platform admin<br/><i>person</i><br/>operators, refunds, audit, health])

    F[[FleetOS<br/><i>software system</i><br/>vehicle rental marketplace and fleet management]]

    PSP[(Payment provider<br/><i>external system</i><br/>simulator, later a provider test mode)]
    MAIL[(Email provider<br/><i>external system</i><br/>Mailpit locally, a real provider in production)]
    LLM[(Claude API<br/><i>external system</i><br/>AI assistant model)]
    OBJ[(Object storage<br/><i>external system</i><br/>DigitalOcean Spaces: vehicle photos)]

    C -->|HTTPS: customer web| F
    OA -->|HTTPS: fleet dashboard| F
    OS -->|HTTPS: fleet dashboard| F
    PA -->|HTTPS: admin dashboard, MFA| F

    F -->|create charge, refund, query status| PSP
    PSP -->|signed webhooks| F
    F -->|send email| MAIL
    F -->|assistant requests, tool use| LLM
    F -->|store and serve photos| OBJ
```

## People

| Person | Uses | What they need from FleetOS | Requirements |
|---|---|---|---|
| Customer (guest or signed in) | Customer web | Find an available car, see the final price, book, pay once, manage and cancel | FR-AVL, FR-PRC, FR-BKG, FR-PAY |
| Operator admin | Fleet dashboard | Vehicles, photos, locations, rates, maintenance, staff, analytics; only their own operator's data | FR-FLT, FR-OPS, FR-IAM-014 |
| Operator staff | Fleet dashboard | Today's pickups and returns at their locations, one-step pickup, return and no-show | FR-OPS-001 to 003, FR-BKG-016 to 018 |
| Platform admin | Admin dashboard | Operators, users, refunds, reconciliation, audit log, health; mandatory MFA | FR-ADM, FR-IAM-017 to 019 |

## External systems

| System | Direction | What crosses the boundary | Trust and failure handling |
|---|---|---|---|
| Payment provider | Both | Outbound: create charge, refund, status query, with idempotency keys. Inbound: signed webhooks | Card data never enters FleetOS (NFR-SEC-010). Webhooks verified by signature and timestamp (FR-PAY-004). Timeouts handled by polling and reconciliation (FR-PAY-007, FR-PAY-013) |
| Email provider | Outbound | Transactional emails | Failures never affect bookings or payments (FR-NTF-011); retried, dead-lettered |
| Claude API | Outbound | Assistant prompts and tool results, with personal data masked | Spend capped at $25 a month; assistant switches off on outage or cap, the rest of FleetOS keeps working (F-11) |
| Object storage | Both | Vehicle photos (metadata stripped), Terraform state | Private bucket; photos served through signed or public-read URLs decided in the Fleet ERD |

## Trust boundaries

1. **Internet to FleetOS**: every request enters through the API gateway over TLS; the three web apps are separate origins (FR-ADM-016).
2. **FleetOS to payment provider**: the most sensitive boundary; signatures in both directions, no card data, every write idempotent.
3. **FleetOS to the AI model**: prompts are untrusted output from the model's point of view and the model's replies are untrusted from ours; the assistant holds no rights beyond the signed-in user's (AI-P3).

The STRIDE threat model (Sprint 2, item A11) walks each boundary.
