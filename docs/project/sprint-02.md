# Sprint 2: Technical Architecture and Foundation

| | |
|---|---|
| Dates | Started 2026-11-28 (ahead of the planned 2026-12-14); closed 2026-11-29 |
| Status | Done. Part A approved at gate G2 (2026-11-28); Part B done and on GitHub (2026-11-29) |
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
- Second push (2026-11-29): CI (`checks`, `secret-scan`) and infra (`terraform`, `helm`) green on `main`. Dependabot: three GitHub Actions bumps merged; the Nest 12, Nest CLI 12, ESLint 10 and `@types/node` 26 bumps closed and ignored (they fail tests, are unsupported by typescript-eslint, or do not match Node 24).
- Not yet run: schema validation of rendered manifests, any cluster.

## Risks this sprint

- Holidays halve capacity (R-24): Part A comes first because it unblocks everything; Part B items B5 and B6 can slip to Sprint 3.
- Architecture documents drifting from later code (R-09): every diagram names the requirement IDs it serves.

## Sprint review (2026-11-29)

| Item | Result |
|---|---|
| Sprint goal met | Yes. Architecture approved at G2; the foundation runs: `docker compose --profile core up` starts the infrastructure and CI is green on GitHub for an empty service |
| Demo | Core profile healthy with database isolation; identity-service image answers `/health` as non-root; CI and infra workflows green on `main`; GitHub environments with approval on staging and production |
| Also delivered | Booked F logo kit, 14 car photos with cutouts in direction H, public repository, every document copied into Notion, stories and status moved to the Notion backlog |
| Changes requested | Stories and status live in Notion, not markdown; every project document is present in Notion; the DigitalOcean cluster waits for a working MVP (ADJ-14) |
| Gate G3 decision | **Deferred by the owner on 2026-11-29**: no cluster in Sprint 3. Cluster, Argo CD and hosted dev come in Sprint 10, after the MVP works locally |

## Retrospective

| Went well | Did not go well | One change for Sprint 3 |
|---|---|---|
| Three builder agents in separate worktrees with non-overlapping files merged without conflicts | The Mac's disk filled up mid-build and crashed Docker; work stopped until caches were cleared | Check free disk space (at least 10 GB) before any Docker work and prune build cache after it |
| Running the real checks after merging caught integration gaps (worktrees seen by Prettier, no `.dockerignore`, formatting) | The first CI run failed the secret scan on the root commit, and Dependabot opened eight pull requests at once | Group Dependabot updates and ignore major versions that need a deliberate upgrade |
| Owner decisions were fast and recorded the same day | Status was kept in markdown tables that duplicated Notion | Update status only in Notion; sprint files keep goal, evidence, review and retro |
