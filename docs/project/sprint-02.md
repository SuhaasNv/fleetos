# Sprint 2: Technical Architecture and Foundation

| | |
|---|---|
| Dates | Started 2026-11-28 (ahead of the planned 2026-12-14); ends 2026-12-25. About half capacity over the holidays |
| Status | In progress: Part A complete (G2 approved 2026-11-28); Part B B2 to B6 done locally 2026-11-29; B1 and B7 done |
| Notion | FleetOS → Sprints → Sprint 2 |

## Sprint goal

> Design the architecture against the agreed requirements and get it approved (gate G2), then lay the foundation every later sprint builds on: monorepo, Docker Compose profiles, CI, Terraform skeleton and design tokens.

## Two parts, one gate

| Part | Work | Ends with |
|---|---|---|
| **A. Architecture** (documents) | C4 diagrams, service boundaries and data ownership, ERDs, API contracts, event contracts, ADRs, threat model, design tokens | **Gate G2**: owner approves the architecture before any service code is written |
| **B. Foundation** (code) | Git and GitHub repository, pnpm monorepo, Docker Compose profiles, CI pipeline, Terraform skeleton for DigitalOcean, Helm chart skeleton | Demo: `docker compose --profile core up` starts the infrastructure and CI passes on an empty service |

Part B is built by builder agents in separate git worktrees, each owning its own files, after G2. Creating the GitHub repository and every push needs the owner's yes at the time.

## Backlog

The sprint backlog and each item's status are in Notion: [Sprint 2](https://app.notion.com/p/426339c78c338128ab9fda2b99dfab54). Part A produced the architecture documents listed in the [ADR index](../adr/README.md) and `docs/architecture/`; Part B produced the monorepo, Compose profiles, CI, Terraform, Helm and GitHub environments.

## Part B verification (2026-11-29, local)

- `pnpm format:check`, `lint`, `typecheck`, `test` (1 of 1), `build` and the dependency-rule check pass; commitlint rejects `wip:` and accepts `feat(identity):`; actionlint passes on both workflows.
- `docker compose --profile core up` starts PostgreSQL, Redis and Mailpit healthy; the `identity` user is refused on `booking_db`. Messaging and observability profiles were checked by the builder (Redpanda cluster info, Grafana data sources, Prometheus ready).
- The identity-service image (262 MB) runs as uid 10001 with a read-only root filesystem and answers `/health`.
- `terraform validate`, `helm lint` and `helm template` pass for dev, staging and prod values.
- On GitHub (2026-11-29): CI `checks` passed on `main`; the infra workflow passed on Dependabot pull requests. Dependabot opened 8 pull requests on day one; the Nest 12 bumps fail tests.
- Not yet run: schema validation of rendered manifests, any cluster.

## Risks this sprint

- Holidays halve capacity (R-24): Part A comes first because it unblocks everything; Part B items B5 and B6 can slip to Sprint 3.
- Architecture documents drifting from later code (R-09): every diagram names the requirement IDs it serves.

## Sprint review

*To be completed at the end of the sprint.*

## Retrospective

*To be completed at the end of the sprint.*
