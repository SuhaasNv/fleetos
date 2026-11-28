# Sprint 2: Technical Architecture and Foundation

| | |
|---|---|
| Dates | Started 2026-11-28 (ahead of the planned 2026-12-14); ends 2026-12-25. About half capacity over the holidays |
| Status | In progress: Part A complete, gate G2 approved 2026-11-28; Part B next |
| Notion | FleetOS → Sprints → Sprint 2 |

## Sprint goal

> Design the architecture against the agreed requirements and get it approved (gate G2), then lay the foundation every later sprint builds on: monorepo, Docker Compose profiles, CI, Terraform skeleton and design tokens.

## Two parts, one gate

| Part | Work | Ends with |
|---|---|---|
| **A. Architecture** (documents) | C4 diagrams, service boundaries and data ownership, ERDs, API contracts, event contracts, ADRs, threat model, design tokens | **Gate G2**: owner approves the architecture before any service code is written |
| **B. Foundation** (code) | Git and GitHub repository, pnpm monorepo, Docker Compose profiles, CI pipeline, Terraform skeleton for DigitalOcean, Helm chart skeleton | Demo: `docker compose --profile core up` starts the infrastructure and CI passes on an empty service |

Part B is built by builder agents in separate git worktrees, each owning its own files, after G2. Creating the GitHub repository and every push needs the owner's yes at the time.

## Backlog (Part A)

| # | Item | Document | Status |
|---|---|---|---|
| A1 | System context (C4 level 1) | [01-system-context.md](../architecture/01-system-context.md) | Draft |
| A2 | Containers (C4 level 2) | [02-containers.md](../architecture/02-containers.md) | Draft |
| A3 | Service boundaries, data ownership, communication rules | [03-service-boundaries.md](../architecture/03-service-boundaries.md) | Draft |
| A4 | ADRs: process, microservices, NestJS, PostgreSQL and database per service, booking concurrency, outbox, saga | [docs/adr/](../adr/README.md) | Draft (first batch) |
| A5 | ADRs 0008 to 0019: Redpanda and events, Redis, ORM, monorepo tooling, auth tokens, Compose locally, DigitalOcean Kubernetes, GitOps, secrets, ingress, assistant service, read models | [docs/adr/](../adr/README.md) | Draft |
| A6 | Component diagrams per service (C4 level 3) | [07-components.md](../architecture/07-components.md) | Draft |
| A7 | Database ERDs per service | [04-data-model.md](../architecture/04-data-model.md) | Draft |
| A8 | API contracts: conventions, endpoint catalogue, OpenAPI drafts for booking and payment | [docs/api/](../api/README.md) | Draft |
| A9 | Event contracts (catalogue, schemas, consumer obligations) | [05-events.md](../architecture/05-events.md) | Draft |
| A10 | Sequence diagrams: reserve, pay and confirm, late payment, cancel and refund, maintenance block | [06-sequences.md](../architecture/06-sequences.md) | Draft |
| A11 | STRIDE threat model, first version | [threat-model.md](../security/threat-model.md) | Draft |
| A12 | Design tokens from direction H Navy Studio | [tokens.md](../design/tokens.md), [tokens.json](../design/tokens.json) | Draft |

## Backlog (Part B, after G2)

| # | Item |
|---|---|
| B1 | Local git repository, `.gitignore`, `.editorconfig`; public GitHub repository `fleetos` (owner's yes to create and push) |
| B2 | pnpm workspace and task runner; package layout from the brief (`apps/`, `services/`, `packages/`, `infrastructure/`, `tests/`) |
| B3 | Docker Compose with profiles `core`, `messaging`, `observability`, `full`; one PostgreSQL with a database and user per service; ARM64 images; measured memory use |
| B4 | CI: format, lint, type check, unit tests, commit-title check, secret scanning, on an empty service |
| B5 | Terraform skeleton for DigitalOcean (no apply until the owner approves the Sprint 3 cluster) |
| B6 | Helm chart skeleton and `deploy/envs/` layout |
| B7 | GitHub environments `dev`, `staging`, `production` with protection rules |

## Risks this sprint

- Holidays halve capacity (R-24): Part A comes first because it unblocks everything; Part B items B5 and B6 can slip to Sprint 3.
- Architecture documents drifting from later code (R-09): every diagram names the requirement IDs it serves.

## Sprint review

*To be completed at the end of the sprint.*

## Retrospective

*To be completed at the end of the sprint.*
