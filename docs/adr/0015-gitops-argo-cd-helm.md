# 0015. GitOps with Argo CD and Helm

| | |
|---|---|
| Status | Accepted (gate G2, 2026-11-28) |
| Date | 2026-11-28 |
| Requirements | C-13, Q13, NFR-DEP-001, NFR-DEP-002, delivery strategy sections 5 and 6 |

## Context

Every staging and production deployment needs the owner's explicit approval (C-13). Images are built once and promoted by digest. Rollback must take under 10 minutes.

## Problem

How are deployments made reviewable, repeatable and reversible, with the approval built into the mechanism rather than remembered?

## Decision

- **Helm** chart per service (one shared chart template with per-service values) in `infrastructure/helm/`.
- **Desired state in Git**: `deploy/envs/<env>/` lists, for each service, the chart version and image digest.
- **Argo CD** in the cluster watches that folder and syncs each namespace; self-heal on, so manual drift is reverted.
- **Promotion is a pull request**: CI commits dev automatically after a merge to `main` (approved by the owner's merge, Q13); for staging and production CI opens a pull request that changes the digest, and repository rules require the owner's review before merge.
- **Rollback** is `git revert` of the promotion commit.
- **Migrations** run as an Argo CD pre-sync Job.
- **Argo Rollouts** is added for blue-green (gateway, frontends) in Sprint 10 and canary (booking, payment) post-roadmap.

## Alternatives considered

| Option | Why not |
|---|---|
| `helm upgrade` from GitHub Actions (push-based) | Simpler, but CI needs cluster credentials and there is no single record of what each environment should run |
| Flux | Equally valid GitOps tool; Argo CD's UI makes sync state and history easier to show in demos and reviews |
| Kustomize instead of Helm | Fine for small variations; Helm's packaging suits nine similar deployables and is named in the brief |

## Consequences

- CI never holds cluster credentials (smaller blast radius if a CI secret leaks).
- The Git history of `deploy/envs/` is the deployment log for DORA metrics.
- Argo CD itself is a cluster component to run and upgrade.

## Trade-offs

GitOps adds a hop (commit, then sync) and a learning curve; in return approvals, audit and rollback come from Git for free.
