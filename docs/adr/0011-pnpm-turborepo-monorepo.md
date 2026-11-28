# 0011. pnpm workspaces and Turborepo for the monorepo

| | |
|---|---|
| Status | Accepted (gate G2, 2026-11-28) |
| Date | 2026-11-28 |
| Requirements | Brief section 16, NFR-DEP-001, delivery strategy section 4 |

## Context

The brief asks for a monorepo with apps, services, packages, infrastructure and tests, where each service builds and deploys on its own. Nine deployables (three frontends, six services) and a gateway share tooling and contract packages.

## Problem

How do we build, test and release only what changed, quickly, without the packages leaking business logic between services?

## Decision

- **pnpm workspaces** for dependencies: strict, fast, one lockfile, no phantom dependencies.
- **Turborepo** for task running: `build`, `lint`, `typecheck`, `test` per package, cached, with `--filter` for "changed since main" in CI.
- Layout from the brief: `apps/` (three frontends), `services/` (gateway and six services), `packages/` (`event-contracts`, `api-contracts`, `config-*` tooling), `infrastructure/` (Docker, Helm, Terraform), `deploy/envs/` (GitOps state), `tests/` (cross-service suites), `docs/`.
- **Dependency rule**: services and apps may depend on `packages/*`; nothing depends on a service or app. Checked in CI.

## Alternatives considered

| Option | Why not |
|---|---|
| Nx | Richer project graph, generators and its own release tool; more configuration and concepts than needed |
| npm or Yarn workspaces | pnpm is faster and stricter about undeclared dependencies |
| Polyrepo (one repository per service) | True independence, but cross-cutting changes (contracts, tooling) need many pull requests; heavy for one person |

## Consequences

- CI builds and tests only affected packages; each service still has its own workflow triggered by its paths.
- Contract packages are versioned with release-please like everything else (delivery strategy 3.1).

## Trade-offs

Turborepo's remote cache is not used (local cache only) to avoid another account and service; CI runs are slightly slower.
