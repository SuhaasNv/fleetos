# Delivery Strategy: Branching, Versioning, Releases and Rollouts

| | |
|---|---|
| Status | v0.3 (Sprint 1), hosting on DigitalOcean Kubernetes with Argo CD. Confirmed or changed by Sprint 2 ADRs |
| Last updated | 2026-11-28 |
| Related | [Ways of working](../project/ways-of-working.md) · [NFRs](../requirements/non-functional-requirements.md) · [Roadmap](../project/roadmap.md) |

This document sets how code moves from a laptop to a running environment: branches, commits, versions, environments, rollouts and rollbacks. It was written after a review of current practitioner guidance (sources at the end). Where sources disagree, the choice and the reason are stated.

Owner rules apply throughout: nothing is pushed, merged to `main`, tagged, released or deployed without the owner's explicit yes at the time; no AI attribution in commits or pull requests.

---

## 1. Branching: trunk-based development with short-lived pull-request branches

### Decision

`main` is the trunk and is always releasable. Every change goes through a short-lived branch and a pull request (the GitHub Flow form of trunk-based development). There is no `develop` branch and there are no long-lived release branches.

| Rule | Value |
|---|---|
| Branch names | `feat/<scope>-<short-desc>`, `fix/...`, `perf/...`, `refactor/...`, `docs/...` (for example `feat/booking-hold-expiry`) |
| Branch lifetime | Merged within 2 days; anything longer is split or hidden behind a feature flag |
| Merge method | Squash merge, so each pull request is one commit on `main` with a Conventional Commit title |
| History | Linear (no merge commits on `main`) |
| Pull request size | Aim under about 400 changed lines excluding generated code and lock files |
| Incomplete work | Merged behind a feature flag, never left on a branch |

### Why

| Option | Fits FleetOS? | Reason |
|---|---|---|
| **Trunk-based with PR branches** (chosen) | Yes | Small, frequent integrations; works with continuous deployment; long-lived branches in a monorepo cause conflicts across service boundaries. It is the model associated with high DORA performance. Every change still gets CI and a review step |
| Strict trunk-based (commit straight to `main`) | Partly | Fastest, but skips the pull request record that a portfolio reviewer wants to see, and skips the place where CI gates run |
| GitFlow (`develop`, `release/*`, `hotfix/*`) | No | Designed for scheduled, versioned releases of shipped software. For continuously deployed web services it adds merges and drift without benefit |

### Hotfixes

Because `main` is always releasable, a hotfix is a normal `fix/` branch with priority review, deployed by the normal pipeline. Production is **rolled forward** with the fix, or rolled back to the previous image digest (section 6). A release branch is created only if an old version must be patched while `main` has moved on incompatibly; this is not expected.

### Repository protection (GitHub rulesets on `main`)

- Pull request required; conversations resolved before merge.
- Required status checks: one aggregate check (`ci-ok`) that depends on the jobs that actually ran for the changed paths, so path-filtered workflows never block a pull request that does not touch them.
- Linear history; force pushes and branch deletion blocked.
- Signed commits: *Should*.
- Merge queue: not needed while there is one author; turned on if parallel pull requests start breaking `main`. Workflows include the `merge_group` trigger so it can be switched on without changes.
- `CODEOWNERS` maps each service folder to its owner (today, one person; it documents ownership boundaries for reviewers).

## 2. Commit messages: Conventional Commits with service scopes

```
<type>(<optional scope>): <description under 50 characters>

<optional body: why, not what>

<optional footer: BREAKING CHANGE: ..., Refs: FOS-US-12>
```

- **Types**: release types `feat`, `fix`, `perf`, `refactor`, `docs`; non-release types `build`, `ci`, `test`, `chore` (owner decision Q11, FleetOS only).
- **Scope** (optional, owner decision Q11): the deployable or package, for example `feat(booking): ...`. Release-please assigns changes to services by the paths they touch, so the scope is for readability. Scopes: `gateway`, `identity`, `fleet`, `booking`, `payment`, `notification`, `assistant`, `customer-web`, `fleet-dashboard`, `admin-dashboard`, `event-contracts`, `api-contracts`, `infra`.
- `feat!:` or a `BREAKING CHANGE:` footer marks a breaking change and triggers a major version.
- Commit titles are checked in CI (commitlint) on the pull request title, since squash merge uses it.

## 3. Versioning

> **Changed 2026-12-02 by [ADR-0023](../adr/0023-release-tags-and-environments.md):** until services deploy independently (revisit in Sprint 10), FleetOS uses **one platform version** with release candidates (`v0.4.0-rc.1`, then `v0.4.0` on the same commit), and a release workflow replaces release-please. The per-service scheme below is the later target.

Different things change at different speeds and have different consumers, so each gets the versioning scheme that fits it.

| What | Scheme | Source of truth | Who relies on it |
|---|---|---|---|
| Deployable service or frontend | SemVer per deployable, **independent** (each service has its own version) | Git tag `booking-service@v1.4.0`, release notes | Humans reading release notes |
| What is actually running | Git commit SHA and **image digest** | Container registry, deployment manifest | Deployments, rollbacks, incident timelines |
| Container image tags | `1.4.0` and `sha-<12 chars>`; never `latest` in any environment | Registry | CI and Helm values (which pin the digest) |
| Public REST APIs | Major version in the path: `/v1/...` | OpenAPI files in `packages/api-contracts` | Frontends, external clients |
| Events | `eventType` + integer `eventVersion` in the envelope | JSON Schemas in `packages/event-contracts` | Other services |
| Shared packages (contracts, tooling) | SemVer, workspace protocol inside the monorepo | Package version | Services in the monorepo |
| Database schema | Ordered migrations per service, forward only | Migration files per service | That service only |
| Documents | Status and date in each document; ADRs numbered, never renumbered | `docs/` | Reviewers |

### 3.1 Release automation: release-please (manifest mode)

- On merge to `main`, release-please reads Conventional Commit titles per path and keeps one release pull request open with the next version and changelog for each changed service.
- Merging that pull request (owner's yes) creates the tag and GitHub release for each service that changed. Unchanged services keep their version.
- **Why release-please over Changesets:** FleetOS already writes Conventional Commits (owner rule), so versions and changelogs can be derived from them with no extra file per pull request. Changesets is the better tool when human-written release notes per package matter more than automation, typically for published libraries. Revisit if changelogs come out unclear.
- **Why independent versions:** services deploy independently (NFR-DEP-001). Locked versions would bump every service when one changes and hide what actually changed.

### 3.2 API versioning and deprecation

- **Non-breaking** (same `/v1`): adding endpoints, adding optional request fields, adding response fields. Clients must ignore unknown fields.
- **Breaking** (needs `/v2`): removing or renaming fields, changing types or meaning, new required inputs, changed error codes.
- An OpenAPI diff check in CI (for example `oasdiff`) fails a pull request that breaks `/v1` without a new version.
- Deprecation: the old version returns a `Deprecation` header and a `Sunset` header with the removal date, is documented, and is removed no sooner than 90 days (or two sprints in this project) after the replacement ships.

### 3.3 Event versioning

- Every event uses the envelope defined in Sprint 2: `eventId`, `eventType`, `eventVersion`, `aggregateId`, `occurredAt`, `correlationId`, `causationId`, `payload`.
- **Compatible change** (same version): add an optional field. Consumers are tolerant readers: they ignore unknown fields and do not fail on missing optional ones.
- **Incompatible change**: publish `eventVersion: 2` alongside version 1 until every consumer has moved, then stop version 1. Producers own the schema; consumers never ask a producer to change a published version.
- Schemas are JSON Schema files in `packages/event-contracts`, checked for compatibility in CI. Redpanda's built-in schema registry is an option to enforce this at runtime; decided in the Sprint 2 event ADR.

### 3.4 Database migrations: expand and contract

Because a rolling or canary deployment runs the old and new versions side by side, every migration must work with both.

1. **Expand** (release N): add new columns or tables, nullable or with defaults. Old code ignores them.
2. **Migrate** (release N): new code writes both; a backfill job fills old rows.
3. **Contract** (release N+1 or later): once no running version reads the old structure, remove it.

Migrations run as a separate job before the new version starts (NFR-DEP-003). They are never rolled back automatically; problems are fixed by a new forward migration.

## 4. Monorepo build and CI

- **Workspace**: pnpm workspaces. Task runner and affected-only builds: Turborepo or Nx, decided by ADR in Sprint 2 (Turborepo is lighter; Nx has stronger project-graph tooling and its own release tooling).
- **Per-service workflows**: each service and frontend has its own workflow triggered by path filters (its folder plus the shared packages it uses), giving independent build and deployment as the brief requires.
- **Pipeline stages per service**: format → lint → type check → unit tests → integration tests (Testcontainers) → contract checks (OpenAPI diff, event schema compatibility) → dependency scan → image build (multi-arch `linux/arm64` + `linux/amd64`) → SBOM → image scan (Trivy) → sign and attest → push → deploy to dev → smoke tests.
- **Third-party actions** are pinned to a full commit SHA; Dependabot or Renovate updates them.

## 5. Environments and promotion

**Build once, promote the same artifact.** CI builds each image once, pushes it to GitHub Container Registry, and Argo CD deploys the same digest to the `dev`, then `staging`, then `prod` namespaces of the DigitalOcean Kubernetes cluster. Only Helm values and secrets change between environments. The full design (namespaces, isolation, data, recovery, naming, cost, observability) is in [environments](environments.md).

```mermaid
flowchart LR
    PR[Pull request<br/>CI checks] -->|owner merges| MAIN[main]
    MAIN --> BUILD[Build, scan, sign<br/>image digest D]
    BUILD -->|commit to deploy/envs/dev| DEV[dev<br/>smoke tests]
    DEV -->|promotion PR, owner merges| STG[staging<br/>E2E, load, chaos]
    STG -->|promotion PR, owner merges| PROD[prod<br/>progressive rollout]
```

## 6. Rollout strategies

| Strategy | How it works | Used for |
|---|---|---|
| **Rolling** | Replace pods a few at a time; readiness probes gate traffic | Default for every backend service |
| **Blue-green** | Run the new version beside the old, test it through a preview service, switch all traffic, switch back to roll back | API gateway and the three frontends |
| **Canary** | Shift a share of traffic to the new version, check metrics, increase or abort automatically | Booking and payment, post-roadmap (pulled in if a sprint finishes early) |

### 6.1 Rolling (default)

`maxUnavailable: 0`, `maxSurge: 25%`, readiness probe on dependencies, `PodDisruptionBudget` so at least one replica stays up, graceful shutdown within 30 seconds (NFR-AVL-004).

### 6.2 Canary for booking and payment (Argo Rollouts)

Steps 25%, 50%, 100% with analysis between them: canary 5xx rate no more than 0.5 percentage points above stable, p95 latency under the NFR target, zero integrity-check violations (booking) and zero duplicate-charge signals (payment); "no data" counts as failure, so a k6 job sends synthetic traffic during analysis. Without a traffic router Argo Rollouts approximates weights by replica counts (25% needs 4 replicas); exact percentages need the Gateway API plugin or a service mesh, because booking and payment are called inside the cluster. Event consumers in a canary pod share partitions with stable pods, which is safe only because consumers are idempotent and event versions are compatible; behaviour changes in event handling ship behind a feature flag.

### 6.3 Blue-green for gateway and frontends

The new version is deployed as "preview" and smoke-tested through a preview service; promotion switches the active service; the old version stays up for 15 minutes for instant switch-back.

### 6.4 Feature flags: separate deploy from release

- Unfinished or risky features ship turned off and are enabled per environment, role or percentage of users.
- OpenFeature SDK with a simple provider first; a flag service can replace it later without code changes.
- Every flag has an owner and a removal date; flags are removed within two sprints of full rollout.

### 6.5 Rollback

| What failed | Action | Target |
|---|---|---|
| Readiness or canary analysis | Kubernetes keeps old pods serving / Argo Rollouts aborts to stable | Automatic |
| Released service | `git revert` of the promotion commit in `deploy/envs/<env>/`; Argo CD syncs the previous digest. Manual `kubectl` changes are undone by Argo CD's self-heal | Under 10 minutes (NFR-DEP-002) |
| Frontend or gateway | Switch blue-green back | Under 1 minute |
| Database migration | Never reversed automatically; a forward fix (migrations are expand-only per release) | Depends on fix |
| Bad feature | Turn the flag off | Under 1 minute |

### 6.6 Release checklist (each production release)

1. Release pull request reviewed; changelog makes sense.
2. CI green; image scanned, signed and attested.
3. Migrations are expand-only for this release.
4. Staging passed smoke, E2E and the relevant failure scenarios.
5. Error budget not exhausted (if it is, only reliability fixes ship).
6. Owner reviews and merges the production promotion pull request.
7. Rollout watched on the dashboard until complete; result recorded in the release notes.

## 7. Software supply chain

- **SBOM** for every image (Syft or the build tool's SBOM output), stored with the release.
- **Vulnerability scanning** with Trivy in CI; critical issues with a fix available fail the build (NFR-SEC-012).
- **Provenance and signing**: GitHub artifact attestations (Sigstore based, verifiable with the GitHub CLI or cosign). GitHub documents attestations as SLSA Build Level 2 on their own and Level 3 when built in an isolated reusable workflow. On free plans attestations are available for **public** repositories only, which is one reason to make the repository public (open question Q8).
- **Verify before run** (*Could*, Sprint 12): an admission policy in the cluster rejects images without a valid signature.

## 8. Measuring delivery (DORA)

From Sprint 10, four measures are recorded from GitHub Actions and the incident log: deployment frequency, lead time for changes, change failure rate and time to restore service. They show whether the practices above work; they are not targets to game.

## 9. Decisions this document asks for

| # | Decision | Proposal |
|---|---|---|
| DS-1 | Branching model | Trunk-based with short-lived PR branches, squash merge |
| DS-2 | Commit types | Owner's five types plus `build`, `ci`, `test`, `chore`, optional scope (decided, Q11) |
| DS-3 | Versioning | Independent SemVer per service via release-please; digests for deployments |
| DS-4 | Rollouts | Rolling by default, blue-green for gateway and frontends, canary for booking and payment post-roadmap (DigitalOcean Kubernetes) |
| DS-5 | Repository visibility | Public `fleetos` (decided, Q8) |

## Sources

Reviewed 2026-11-28. Most are practitioner articles rather than standards; official documentation was preferred where available.

- [Trunk-based development vs GitFlow (Mergify)](https://mergify.com/blog/trunk-based-development-vs-gitflow-which-branching-model-actually-works/)
- [Git branching strategies compared (DEV Community)](https://dev.to/instadevops/git-branching-strategies-trunk-based-vs-gitflow-vs-github-flow-4ejb)
- [Trunk-based development vs GitFlow (DeployHQ)](https://www.deployhq.com/blog/trunk-based-development-vs-gitflow)
- [Trunk-based development vs GitFlow (Flagsmith)](https://www.flagsmith.com/blog/trunk-based-development-vs-gitflow)
- [Changesets vs release-please comparison (Bonvoy docs)](https://zweer.github.io/bonvoy/comparison.html)
- [Independent vs locked versioning in a workspace (Prosopo)](https://prosopo.io/blog/versioning-workspaces-locked-or-independent/)
- [Releasing projects independently (Nx docs)](https://nx.dev/docs/guides/nx-release/release-projects-independently.md)
- [Canary analysis with Argo Rollouts and Prometheus (OneUptime)](https://oneuptime.com/blog/post/2026-02-26-argocd-canary-analysis-prometheus/view)
- [Argo Rollouts canary monitoring gotchas (Last9)](https://last9.io/blog/argo-rollouts-canary-monitoring-last9)
- [Flagger vs Argo Rollouts (OneUptime)](https://oneuptime.com/blog/post/2026-03-13-flagger-vs-argo-rollouts-comparison/view)
- [Artifact attestations (GitHub Docs)](https://docs.github.com/en/actions/concepts/security/artifact-attestations)
- [Reach SLSA Level 3 with GitHub Artifact Attestations (GitHub Blog)](https://github.blog/enterprise-software/devsecops/enhance-build-security-and-reach-slsa-level-3-with-github-artifact-attestations/)
- [Available rules for rulesets (GitHub Docs)](https://docs.github.com/en/enterprise-server@3.20/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets)
