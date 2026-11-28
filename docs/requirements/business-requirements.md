# Business Requirements Document (BRD)

| | |
|---|---|
| Document | FleetOS Business Requirements |
| Version | 0.1 (draft) |
| Status | Awaiting owner review (Sprint 1) |
| Last updated | 2026-11-28 |
| Author | Solution architecture |
| Approver | Product Owner |

## What a BRD is for

The BRD states **what the business needs and why**, in business language, without describing screens or technology. The [PRD](product-requirements.md) then describes the product that meets those needs, and the [functional requirements](functional-requirements.md) describe testable system behaviour. Each business requirement below traces forward to the requirements that satisfy it, so nothing in the product exists without a business reason, and no business need is forgotten.

```mermaid
flowchart LR
    P[Problems<br/>P-C, P-O, P-P] --> BR[Business requirements<br/>BR-nn]
    BR --> PRD[Product features<br/>epics E1 to E14]
    PRD --> FR[Functional requirements<br/>FR-xxx-nnn]
    BR --> NFR[Non-functional requirements<br/>NFR-xxx-nnn]
    FR --> AC[Acceptance criteria<br/>and tests]
    NFR --> AC
```

## 1. Executive summary

FleetOS is a vehicle rental marketplace where independent rental operators list specific vehicles and customers book and pay online. The business need is a single trustworthy system for availability, booking and payment that ends double bookings, fixes prices at checkout, and guarantees that every payment ends in a confirmed booking or a refund. See the [problem statement](../product/02-problem-statement.md) and [vision](../product/01-product-vision.md).

## 2. Business objectives

The objectives OBJ-1 to OBJ-7 are defined with measures and targets in the [product vision](../product/01-product-vision.md#4-business-objectives). OBJ-1 (no double bookings) and OBJ-2 (payment integrity) are mandatory for any release.

## 3. Stakeholders

See the [stakeholder register](../product/03-stakeholders.md). Approval authority for this document rests with the Product Owner.

## 4. Business requirements

| ID | Business requirement | Problem addressed | Objective | Satisfied by |
|---|---|---|---|---|
| BR-01 | Customers can find vehicles that are actually available at a location for their dates and see the final price before committing. | P-C1, P-C2 | OBJ-3 | FR-AVL-001 to 007, FR-PRC-001 to 004 |
| BR-02 | Customers can book and pay online in one sitting and get confirmation within a minute in normal conditions. | P-C1 | OBJ-3 | FR-BKG-001, 006, FR-PAY-001 to 007, NFR-PERF-005 |
| BR-03 | A vehicle is never committed to two customers for overlapping times. | P-O1 | OBJ-1 | FR-BKG-004, 005, NFR-CON-001, NFR-CAP-004 |
| BR-04 | Customers can view, cancel and get refunds for their bookings themselves under a published policy, and can ask for a review when the policy gives no refund. | P-C3, P-C4 | OBJ-3 | FR-BKG-010 to 014, FR-PAY-008, 011, 012 |
| BR-05 | Every successful payment is settled (a confirmed booking, or the refund its cancellation policy or an admin decision set), and no customer is charged twice for one booking. | P-P1, P-O3 | OBJ-2 | FR-PAY-002, 004, 005, 013, 015, FR-BKG-008, NFR-CON-002 |
| BR-06 | The platform never handles or stores card numbers or security codes. | Risk to customers and the business | OBJ-2 | FR-PAY-009, NFR-SEC-010 |
| BR-07 | Operators maintain their own vehicles, photos, locations and rates. | P-O1 | OBJ-4 | FR-FLT-001 to 013 |
| BR-08 | Vehicles in maintenance cannot be booked, and conflicts with existing bookings are surfaced before maintenance is scheduled. | P-O2 | OBJ-1, OBJ-4 | FR-FLT-014 to 016 |
| BR-09 | Counter staff can run pickups, returns and no-shows quickly, with access limited to what that job needs. | P-O1 | OBJ-4 | FR-OPS-001 to 003, FR-BKG-016 to 018, FR-IAM-014 |
| BR-10 | Operators can see utilisation, bookings and revenue for their fleet. | P-O4 | OBJ-4 | FR-OPS-005 to 007 |
| BR-11 | An operator can never see or change another operator's data. | P-P3 | OBJ-1 | FR-OPS-009, NFR-SEC-005 |
| BR-12 | The platform decides which businesses become operators and can suspend them. | P-P3 | | FR-ADM-004, 005 |
| BR-13 | Customers and staff are informed by email of every change to their bookings, money and account security, and a failed message never undoes a booking or payment. | P-C4 | OBJ-3 | FR-NTF-001 to 013 |
| BR-14 | Accounts are protected: verified email, passwords stored with a modern memory-hard hash (Argon2id), short-lived sessions that can be revoked, protection from password guessing. | Account takeover risk | | FR-IAM-001 to 020, NFR-SEC-001 to 004 |
| BR-15 | Administrators can trace and resolve any booking or payment issue from one place, and every privileged action is recorded. | P-P2 | OBJ-5 | FR-ADM-007 to 012, FR-ADM-016 to 051 ([admin dashboard](admin-dashboard.md)), NFR-SEC-011 |
| BR-16 | The core booking journey keeps working when supporting parts of the platform fail. | P-P1 | OBJ-6 | NFR-AVL-001, 006, failure scenarios F-01 to F-10 |
| BR-17 | Customers can rely on reviews written only by people who rented the vehicle. | Trust | OBJ-3 | FR-REV-001 to 004 |
| BR-19 | Customers, operators and admins can get things done faster by asking in plain words, without the assistant ever acting for them unasked or blocking access to a person. | Support load, P-C3 | OBJ-3 | FR-AI-001 to 017, NFR-AI-001 to 009 ([AI assistant](ai-assistant.md)) |
| BR-20 | Customers are never charged more than the price they accepted, are protected when the booked car becomes unavailable, and have evidence of the car's condition. | [User research](../product/08-user-pain-points-research.md) UP-1 to UP-6 | OBJ-1, OBJ-2 | RULE-42, RULE-44, FR-BKG-022 to 025, FR-PAY-016 |
| BR-18 | Every claim about the platform's performance, reliability or security is backed by recorded evidence. | Portfolio credibility | OBJ-6, OBJ-7 | NFR ground rules, test reports |

## 5. Business rules

Policies (hold time, cancellation tiers, pricing, pickup grace, retention) are in [business rules](business-rules.md).

## 6. Scope

In scope, future and out of scope are in [product scope](../product/06-product-scope.md). The scope decisions PD-01 to PD-08 (specific-vehicle booking, multi-operator marketplace, platform collects payments, round trip only, daily pricing, admin-onboarded operators, declared driver eligibility, 15-minute hold) are part of this BRD.

## 7. Constraints and assumptions

See [constraints and assumptions](constraints-and-assumptions.md). The most important: one developer, a MacBook Air M3 with OrbStack, local-first development, low cloud budget, no live payments.

## 8. Risks

See the [risk register](risk-register.md). Highest business-level risks: scope too large for one person in 12 sprints (R-01), payment and booking inconsistency (R-04), and over-engineering crowding out a working product (R-02).

## 9. Success criteria

The business requirements are met when the acceptance criteria in [acceptance criteria](acceptance-criteria.md) pass and the [success metrics](success-metrics.md) are recorded with evidence.

## 10. Dependencies

| Dependency | Needed for | Mitigation |
|---|---|---|
| Payment provider (simulated first) | BR-02, BR-05 | Adapter interface; simulator covers failure modes real providers have |
| Email delivery (Mailpit locally) | BR-13 | Adapter interface |
| Map and geocoding data for locations | BR-01 | Operators enter coordinates or pick on a map; geocoding is optional |
| DigitalOcean account | Sprint 3 onward | Budget alert; everything also runs locally |

## 11. Approval

| Version | Date | Decision | By |
|---|---|---|---|
| 0.1 | 2026-11-28 | Drafted for review | Solution architecture |
| | | Approved / changes requested | Product Owner |
