# Stakeholders

| | |
|---|---|
| Status | Draft v0.1, awaiting owner review (Sprint 1) |
| Last updated | 2026-11-28 |
| Related | [Personas](04-user-personas.md) · [BRD](../requirements/business-requirements.md) |

## 1. Stakeholder register

| ID | Stakeholder | Type | Interest in FleetOS | Influence | In this project, represented by |
|---|---|---|---|---|---|
| SH-01 | Product owner and engineer | Internal | Scope, quality, learning outcomes, portfolio value | High | The project owner |
| SH-02 | Customers (renters) | User | Find, book and manage a rental quickly at a fair, fixed price | High (adoption) | Personas P1 and P2, usability scripts |
| SH-03 | Operator administrators | User | Fleet listed correctly, no double bookings, utilisation insight | High | Persona P3 |
| SH-04 | Operator counter staff | User | Fast pickup and return processing | Medium | Persona P4 |
| SH-05 | Platform administrators | User | Operator onboarding, refunds, disputes, platform health | High | Persona P5 |
| SH-06 | Customer support | Internal | Look up any booking and its payment and messages | Medium | Covered by the platform admin role in v1 |
| SH-07 | Finance | Internal | Payments reconcile with bookings; refund records | Medium | Reconciliation reports, admin payment views |
| SH-08 | Security and compliance | Internal | Card data never stored, personal data protected, audit trail | High (can block release) | Security architecture and threat model (Sprint 2 onwards) |
| SH-09 | Payment provider | External system | Correct API use, verified webhooks | Medium | Simulated provider, later a provider test mode |
| SH-10 | Email and SMS providers | External system | Correct sending, bounce handling | Low | Mailpit locally |
| SH-11 | Technical reviewers (engineers, managers, interviewers) | Audience | Sound decisions, honest evidence, readable code | High for the portfolio goal | Architecture walkthrough, ADRs, test reports |

## 2. Power and interest

```mermaid
quadrantChart
    title Stakeholder power and interest
    x-axis Low interest --> High interest
    y-axis Low influence --> High influence
    quadrant-1 Manage closely
    quadrant-2 Keep satisfied
    quadrant-3 Monitor
    quadrant-4 Keep informed
    Product owner: [0.95, 0.95]
    Customers: [0.85, 0.75]
    Operator admins: [0.85, 0.8]
    Platform admins: [0.7, 0.72]
    Security and compliance: [0.45, 0.85]
    Technical reviewers: [0.6, 0.65]
    Counter staff: [0.75, 0.4]
    Finance: [0.55, 0.45]
    Support: [0.6, 0.35]
    Payment provider: [0.3, 0.5]
    Email provider: [0.2, 0.2]
```

## 3. Stakeholders to system roles

Business stakeholders map to four system roles. The prompt names three user types; the operator type is split in two so that counter staff do not get pricing and fleet-editing rights they do not need (least privilege).

| System role | Stakeholders | Scope of access |
|---|---|---|
| `CUSTOMER` | SH-02 | Own profile, own bookings, own payments and refunds, public catalogue |
| `OPERATOR_ADMIN` | SH-03 | Everything belonging to their operator: vehicles, locations, maintenance, rates, bookings, staff accounts, analytics |
| `OPERATOR_STAFF` | SH-04 | Their operator's bookings at assigned locations: view, pick up, return, mark no-show |
| `PLATFORM_ADMIN` | SH-05, SH-06, SH-07 | Platform-wide: users, operators, bookings, payments, refunds, audit logs, health |

A guest (not signed in) can browse the catalogue, search and see prices, but cannot book.

`PLATFORM_ADMIN` is further divided into admin permission groups (Support, Finance, Operations, Super admin) so each admin job gets only the permissions it needs; see [admin dashboard requirements](../requirements/admin-dashboard.md#2-access-model).

## 4. Communication plan (solo project)

| What | When | Where |
|---|---|---|
| Sprint plan and goal | Start of each sprint | `docs/project/sprint-NN.md` |
| Progress and blockers | End of each working session | `PROJECT_STATUS.md` |
| Demo and review | End of each sprint | Sprint review section in `docs/project/sprint-NN.md` |
| Decisions | When made | ADRs (`docs/adr/`), product decisions in the PRD |
