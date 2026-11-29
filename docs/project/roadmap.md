# Roadmap

| | |
|---|---|
| Status | v0.5, owner decision 2026-11-29: DigitalOcean waits for a working MVP (ADJ-14) |
| Last updated | 2026-11-29 |
| Related | [PRD](../requirements/product-requirements.md) · [Ways of working](ways-of-working.md) · [Risk register](../requirements/risk-register.md) · [Environments](../engineering/environments.md) |

## 1. Capacity

The owner has **25 or more hours a week** (owner decision Q6): about **50 hours per sprint**. Sprints 2 and 3 fall over Christmas and New Year and are planned at about half capacity. A sprint that cannot fit its *Must* items moves its *Should* items to the post-roadmap backlog rather than borrowing from the next sprint; a sprint that finishes early pulls items back from that backlog (owner decision: keep the design-review cuts, pull back when ahead).

## 2. Plan

| Sprint | Dates (planned) | Theme | Demo at sprint review | Epics |
|---|---|---|---|---|
| 1 | 2026-11-30 to 2026-12-11 | Discovery and solution architecture | Requirements pack reviewed and accepted; backlog in Notion; six front-end design directions | |
| 2 | 2026-12-14 to 2026-12-25 (half capacity) | Technical architecture and foundation | C4 diagrams, ADRs, contracts, threat model; `docker compose --profile core up` starts infrastructure; CI on an empty service; Terraform skeleton for DigitalOcean and GitHub environments | E11 |
| 3 | 2026-12-28 to 2027-01-08 (half capacity) | Identity and authentication | Register, verify email, sign in, refresh, sign out, reset password from the customer web; Argon2id; admin MFA | E1, E6 (part) |
| 4 | 2027-01-11 to 2027-01-22 | Fleet management | Operator admin adds vehicles, photos, locations, maintenance; invites staff; admin onboards an operator | E2 |
| 5 | 2027-01-25 to 2027-02-05 | Availability, pricing and the event backbone | Search by location and dates with filters and quotes; Redpanda and the transactional outbox carry fleet changes into Booking's local copy | E3, E11 |
| 6 | 2027-02-08 to 2027-02-19 | Booking engine | Reserve with hold and countdown; 100-user concurrency test passes in CI; holds expire; maintenance blocks live in Booking | E4 |
| 7 | 2027-02-22 to 2027-03-05 | Payments and notifications | Reserve, pay (simulated), confirmed, email; reconciliation and refunds; failure scenarios F-02, F-03, F-06 to F-09 | E5, E6 |
| 8 | 2027-03-08 to 2027-03-19 | Customer application, reviews and AI assistant Tier 1 for customers | Polished phone-first customer journey from home to cancellation; reviews; the assistant searches in plain words, answers "what if I cancel?", explains my booking and hands over to a person | E7, E10, E14 |
| 9 | 2027-03-22 to 2027-04-02 | Counter, core admin and the admin assistant | Counter day (today view, pickup, return, no-show, overrun alert); core admin with permission groups, step-up and masked data; the admin assistant explains a booking | E8, E9, E14 |
| 10 | 2027-04-05 to 2027-04-16 | DevOps and Kubernetes | **DigitalOcean Kubernetes cluster** with Argo CD (gate G3), **dev** and **staging** namespaces; release pipeline with signed images and promotion pull requests; rolling and blue-green deployments with rollback; autoscaling, probes and network policies verified | E11 |
| 11 | 2027-04-19 to 2027-04-30 | Observability and SRE | Dashboards, SLOs, alerts, load test report, failure scenarios run in staging with incident reports; assistant evaluation results and F-11 | E12, E14 |
| 12 | 2027-05-03 to 2027-05-14 | Production hardening | **production** namespace on its own node pool, always on, Managed PostgreSQL with point-in-time recovery; first release promoted from staging; security review and ZAP scan; restore drill timed; architecture walkthrough | E13 |

### Post-roadmap backlog

Pulled into a sprint only when it has room:
- Admin *Should* items (FR-ADM-024 to 046 marked S, four-eyes refunds, break-glass account).
- AI assistant Tier 2 and Tier 3.
- Canary deployments for booking and payment (Argo Rollouts).
- Rental extension and date changes (FR-BKG-026, 027), operator review replies, passkeys, a real payment provider in test mode, OpenSearch.

## 3. Adjustments to the brief's roadmap

The [project brief](project-brief.md) allows changes with a documented reason.

| # | Change | Reason |
|---|---|---|
| ADJ-1 | Each backend sprint (3 to 7) ships a plain but working UI for its slice; Sprint 8 polishes the customer app and completes the design system | The brief requires vertical slices and also puts the customer app in Sprint 8; slices win, polish stays in Sprint 8 |
| ADJ-2 | A minimal Notification service (direct call, Mailpit) in Sprint 3 for verification and reset emails; Sprint 7 moves all emails onto events | Sprint 3 needs email before payments exist. Planned rework |
| ADJ-3 | *Superseded by ADJ-9* | |
| ADJ-4 | Structured logs, correlation IDs, health endpoints and basic metrics in every sprint from Sprint 3; Sprint 11 adds the full stack, SLOs and alerts | The Definition of Done requires logs and metrics for every feature |
| ADJ-5 | STRIDE threat model from Sprint 2, updated each sprint, reviewed in Sprint 12 | Security designed in |
| ADJ-6 | Pickup, return and no-show built in Sprint 9 with the counter screens | They need the counter UI to be demonstrable |
| ADJ-7 | Three shared environments plus local, CI and PR environments | Owner requirement; see [environments](../engineering/environments.md) |
| ADJ-8 | *Superseded by ADJ-13* | |
| ADJ-9 | Redpanda and the outbox in Sprint 5; gate G3 for the broker before Sprint 5 | Sprint 5 search needs fleet data by events; takes risk out of Sprint 7 |
| ADJ-10 | *Superseded by ADJ-13* (was a separate Sprint 13 for the AI assistant) | |
| ADJ-11 | Design-review cuts: admin items FR-ADM-024 to 046 as *Should*, canary post-roadmap, reviews in Sprint 8 | Fit the plan without dropping any *Must* behaviour |
| ADJ-12 | Hosting on **DigitalOcean Kubernetes** (DOKS, Singapore) instead of Azure, with Terraform and Argo CD; a hosted dev namespace from Sprint 3, which brings Kubernetes forward from the brief's "after the core works" with a minimal Helm chart until Sprint 10. (Railway was chosen first and replaced the same day.) | Owner decisions Q7 and Q14 |
| ADJ-13 | AI assistant Tier 1 inside the 12 sprints: customers in Sprint 8, the admin "explain a booking" in Sprint 9, evaluation in Sprint 11 | Owner decision: with 25+ hours a week it fits |
| ADJ-14 | The DigitalOcean cluster, Argo CD and the hosted **dev** namespace move from Sprint 3 to Sprint 10, after a working MVP (search, reserve, pay and confirm, from Sprint 7); until then everything runs locally on Docker Compose | Owner decision 2026-11-29: no cloud spend before the product works end to end. Supersedes the Sprint 3 part of ADJ-12 and Q13/Q14 timing |

## 4. Milestones and approval gates

| Gate | When | Needs |
|---|---|---|
| G1 Solutioning → technical architecture | End of Sprint 1 | Owner approves the requirements pack |
| G2 Technical architecture → implementation | End of Sprint 2 | Owner approves C4, ADRs, contracts and foundation |
| G3 Major infrastructure | Before Sprint 5 (broker) and Sprint 10 (Kubernetes cluster with dev and staging, after a working MVP; ADJ-14) | Rationale presented and approved |
| G4 Any deployment to staging or production | Sprints 10 to 12 | Explicit yes each time (dev deploys come with an approved merge, Q13) |

## 5. Change log

| Date | Change | Reason |
|---|---|---|
| 2026-11-28 | v0.1 with ADJ-1 to ADJ-8 | Sprint 1 planning |
| 2026-11-28 | v0.2: capacity check, Sprint 13, ADJ-9 to ADJ-11 | Sprint 1 design review |
| 2026-11-28 | v0.3: 25+ hours a week, Railway (ADJ-12), AI back in Sprints 8 and 9 (ADJ-13), Sprint 13 removed | Owner answers to Q1 to Q20 |
| 2026-11-28 | v0.4: ADJ-12 changed from Railway to DigitalOcean Kubernetes | Owner decision after cost and capability comparison |
| 2026-11-29 | v0.5: ADJ-14, cluster and hosted dev moved to Sprint 10 after a working MVP | Owner decision at the Sprint 2 review |
