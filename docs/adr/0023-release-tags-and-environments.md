# 0023. Release tags, release candidates and what each environment runs

| | |
|---|---|
| Status | Accepted (owner, 2026-12-02) |
| Date | 2026-12-02 |
| Requirements | NFR-DEP-001 to 003, [Delivery strategy](../engineering/delivery-strategy.md) sections 3, 5 and 6, [Environments](../engineering/environments.md), roadmap ADJ-14 |

## Context

The owner asked for a plan for tagging builds: release candidates, final releases, and what runs in dev, staging and production. The [delivery strategy](../engineering/delivery-strategy.md) already says "build once, promote the same image" and never `latest`, but it plans one SemVer version per service with release-please and says nothing about release candidates. Until Sprint 10 there is no cloud (ADJ-14): dev, staging and production do not exist yet, only Docker Compose on the owner's Mac.

## Problem

How are builds named and tagged from a commit on `main` to production, so that anyone can tell what is running where, a candidate can be tested before it becomes a release, and a rollback goes back to a known build?

## Decision

### One version for the whole platform, until services deploy on their own

- One SemVer version for FleetOS as a whole: `vMAJOR.MINOR.PATCH`, with release candidates as `vX.Y.Z-rc.N`.
- **0.x until the first production release.** Each sprint is a minor version: Sprint 3 is `v0.3.0`, Sprint 4 is `v0.4.0`. Fixes after a release are patches (`v0.4.1`). The first production release at the end of Sprint 12 is `v1.0.0`.
- Every service and app built from a tagged commit carries that version. Services that did not change still get the new tag; their image digest stays the same, so nothing is redeployed for them.
- This replaces "SemVer per service" in the delivery strategy for now. Per-service versions come back when services are released on different days (revisit in Sprint 10).

### What gets tagged, and by whom

| Step | Git tag | Image tags (GitHub Container Registry) | Who |
|---|---|---|---|
| Every merge to `main` | none | `sha-<12 characters>` | CI, automatically |
| Release candidate | `v0.4.0-rc.1` on a `main` commit with green CI | the same images also tagged `0.4.0-rc.1` (no rebuild) | Owner's yes, then a release workflow |
| Fix during the candidate | `v0.4.0-rc.2` on the fixed commit | `0.4.0-rc.2` | Owner's yes |
| Final release | `v0.4.0` on **the same commit** as the accepted candidate | `0.4.0` on the same digest | Owner's yes |
| Hotfix after a release | branch `hotfix/0.4.1` from the `v0.4.0` tag, then `v0.4.1-rc.1` and `v0.4.1`; the fix is also merged into `main` | as above | Owner's yes |

- Tags are never moved or deleted, and never `latest`. A mistake gets a new number.
- Images are built once per commit. A tag only adds a name to an existing digest, so the build tested as a candidate is byte for byte the build released.
- A GitHub Release is created for each final tag (and marked pre-release for candidates) with notes generated from the Conventional Commit titles since the last final release.
- Every service reports its version and commit in `/health`, and each web app shows the version in its footer, so a bug report names the build.
- `v*` tags can never be moved or deleted (tag ruleset). GitHub does not let a personal-account repository exempt the release workflow from a tag-creation rule, so creation is not restricted by a rule: only the owner and the release workflow have write access, and every tag still needs the owner's yes. Revisit if the repository moves to an organisation. (Amended 2026-12-03, see ADR-0024.)

### What each environment runs

| Environment | Runs | How it gets there | Approval |
|---|---|---|---|
| **Local** (now) | whatever is checked out | Docker Compose | none |
| **dev** (cluster, from Sprint 10) | the latest `main` (`sha-…`) | CI commits the digest to `deploy/envs/dev`; Argo CD syncs | none |
| **staging** (from Sprint 10) | release candidates only (`-rc.N`) | release workflow opens a promotion pull request to `deploy/envs/staging` | owner merges; GitHub environment `staging` requires the owner |
| **prod** (from Sprint 12) | final releases only | promotion pull request to `deploy/envs/prod` with the same digests that passed staging | owner merges; GitHub environment `production` requires the owner |

A release candidate passes staging (smoke, end-to-end, and the load and failure tests that apply) before the same commit is tagged final. Rollback in staging or production is a `git revert` of the promotion commit, which returns Argo CD to the previous digests (delivery strategy section 6.5).

### Until the cloud exists (Sprints 4 to 9)

- Each sprint review that the owner accepts ends with a candidate and a release: `v0.N.0-rc.1` when the sprint's demo runs end to end on Compose, and `v0.N.0` when the owner accepts the review.
- A release workflow (`workflow_dispatch`, inputs: version and candidate or final) checks that CI is green on the commit, creates the tag, adds the version tags to the commit's images and writes the GitHub Release. Images are pushed to GitHub Container Registry from Sprint 4, when the Docker images task lands.
- Earlier sprints get tags too, on the commits the owner already accepted: `v0.3.0` on `c5a2e0b` (Sprint 3 closed). Sprints 1 and 2 were documentation and foundation and get no release.

## Alternatives considered

| Option | Why not now |
|---|---|
| SemVer per service with release-please (the current plan) | Fits services released independently; today all services ship together at each sprint review, and per-service tags would multiply release work without telling the owner anything more |
| CalVer (`2026.12.0`) | Says when, not what changed; SemVer matches the sprint and roadmap language and the owner's other projects |
| Rebuild images for each tag | A rebuilt image is a different artifact from the one tested; retagging the same digest is the point of a candidate |
| A long-lived `develop` or `release` branch | Trunk-based development stays (delivery strategy section 1); candidates are tags on `main`, not branches |

## Consequences

- Delivery strategy section 3 changes from "SemVer per service" to one platform version until Sprint 10; section 3.1 (release-please) is replaced by the release workflow above.
- New work in Sprint 4: image builds pushed to GitHub Container Registry with `sha-…` tags, the release workflow, version in `/health` and the app footers, and a tag ruleset.
- The owner gives a yes for every tag, as for every push.

## Trade-offs

One version for everything is simpler to read and release, but it bumps services that did not change, and it will need revisiting when services start deploying on their own schedules.
