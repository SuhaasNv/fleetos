# Business Constraints, Assumptions and Dependencies

| | |
|---|---|
| Status | Draft v0.1, awaiting owner review (Sprint 1) |
| Last updated | 2026-11-28 |
| Related | [BRD](business-requirements.md) · [NFRs](non-functional-requirements.md) · [Risk register](risk-register.md) |

A **constraint** is a limit we must work within. An **assumption** is something we believe to be true but have not confirmed; if it turns out false, a plan changes. Every assumption has an owner and a date by which it should be confirmed. ⚑ marks items that need an answer from the owner.

## 1. Constraints

| ID | Constraint | Type | Consequence |
|---|---|---|---|
| C-01 | One developer (the owner), working with an AI assistant | Team | Scope must fit one person; automation over manual process; ceremonies are lightweight |
| C-02 | Twelve two-week sprints | Time | About 24 weeks; scope is cut before quality |
| C-03 | MacBook Air M3, macOS, OrbStack | Hardware | ARM64 images; no local Kubernetes early; Compose profiles; local resource budget (NFR-PORT-002) |
| C-04 | Technology stack set by the brief: NestJS, TypeScript, PostgreSQL, Redis, Redpanda, React 19, Vite, Tailwind, GitHub Actions, Kubernetes, Helm, Terraform. Owner decision 2026-11-28: hosting on DigitalOcean (DOKS) instead of Azure | Technology | Changes need an ADR with a strong reason |
| C-05 | Five core services and one gateway | Architecture | Boundaries by business capability; no further splitting without an ADR. A sixth service for the AI assistant was approved by the owner (Q16) |
| C-06 | Each service accesses only its own database | Architecture | Cross-service data through APIs or events |
| C-07 | One PostgreSQL container locally, with a database and credentials per service | Local infrastructure | Isolation enforced by credentials, not by separate servers |
| C-08 | No live payments; simulated provider first | Legal and financial | Provider adapter; no real card data ever |
| C-09 | DigitalOcean hosting budget: about $65 a month in Sprints 3 to 9, $90 in Sprints 10 to 11, $125 to $135 from Sprint 12; AI assistant spend capped at $25 a month | Financial | Usage alerts and a budget on the account; staging scaled down when idle; actual cost recorded each sprint |
| C-10 | Passwords hashed with Argon2id | Security (owner requirement) | NFR-SEC-001; worker pool sizing considered in capacity planning |
| C-11 | Agile tracking (epics, stories, sprints) in Notion | Process (owner decision) | Repository keeps roadmap, Definition of Ready and Done, sprint reviews; Notion holds the live backlog |
| C-12 | No AI attribution in commits or pull requests | Process (owner rule) | |
| C-13 | Nothing is pushed, merged to main, tagged, released or deployed without the owner's explicit yes each time | Process (owner rule) | Release steps stop for approval |
| C-14 | FleetOS is not a legal or compliance product | Legal | Privacy and security follow recognised principles; no claim of regulatory compliance |

## 2. Assumptions

| ID | Assumption | If false | Confirm by | Status |
|---|---|---|---|---|
| A-01 | A single launch market with one currency and one tax rate: SGD with 9% GST | Multi-currency pricing and tax rules needed | End of Sprint 1 | Confirmed |
| A-02 | English only | Internationalisation work in the frontends and emails | End of Sprint 1 | Open |
| A-03 | The MacBook Air has 16 GB of RAM | With 8 GB, the `full` profile cannot run alongside an IDE and browser; observability would run only on demand | Sprint 2 | Confirmed |
| A-04 | The owner has 25 or more hours per week (about 50 hours per sprint; about half in Sprints 2 and 3 over the holidays) | Sprint scope shrinks or the roadmap stretches | End of Sprint 1 | Confirmed |
| A-05 | A DigitalOcean account hosts a DOKS cluster from Sprint 3 (dev), adds staging in Sprint 10 and production in Sprint 12 | Run everything locally and document the hosting design | Sprint 2 | Confirmed (owner chose DigitalOcean) |
| A-06 | A public GitHub repository named `fleetos` | CI and Issues cannot be used | Sprint 2 | Confirmed |
| A-07 | The simulated provider reproduces the failure modes of real providers well enough (declines, timeouts, late and duplicate webhooks) | Integration with a provider's test mode reveals gaps | Sprint 7 | Open |
| A-08 | PostgreSQL search is fast enough for the reference data set (NFR-CAP-002) | Introduce OpenSearch (with an ADR) | Sprint 5 | Open |
| A-09 | Operators enter location coordinates (or pick on a map); no paid geocoding service | Add a geocoding adapter | Sprint 4 | Open |
| A-10 | Rental demand is spread across many vehicles; contention on one vehicle is rare except in tests | Hot-vehicle contention needs queueing | Sprint 11 | Open |
| A-11 | Email is enough for Release 1 notifications | SMS adapter becomes Must | Sprint 7 | Open |

## 3. Dependencies

| ID | Dependency | Needed by | Kind |
|---|---|---|---|
| D-01 | Container images available for ARM64 (PostgreSQL, Redis, Redpanda, Mailpit, Grafana stack) | Sprint 2 | Technical |
| D-02 | Payment provider test-mode account (later, optional) | After Sprint 7 | External |
| D-03 | DigitalOcean account with billing | Sprint 3 | External |
| D-04 | Domain name (low cost) and TLS certificates; needed for separate app origins such as `admin.<domain>` (FR-ADM-016) | Sprint 10 | External |
| D-05 | Notion workspace with the FleetOS backlog | Sprint 1 | Tooling |
| D-06 | GitHub repository with Actions minutes | Sprint 2 | Tooling |
