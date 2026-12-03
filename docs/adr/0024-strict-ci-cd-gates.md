# 0024. Strict CI/CD gates from pull request to production

| | |
|---|---|
| Status | Accepted (owner, 2026-12-03) |
| Date | 2026-12-03 |
| Requirements | NFR-DEP-001 to 003, NFR-SEC, [Delivery strategy](../engineering/delivery-strategy.md) sections 1, 4, 5 and 7, [ADR-0023](0023-release-tags-and-environments.md) |

## Context

The owner asked for a strict, current DevOps pipeline, and confirmed on 2026-12-03 that FleetOS keeps one trunk (`main`) with environment folders (`deploy/envs/dev|staging|prod`) rather than long-lived environment branches (ADR-0023 stands).

The delivery strategy already promises SBOMs, Trivy scans, signed attestations and SHA-pinned actions, but CI today only runs format, lint, type check, tests, a secret scan, the end-to-end smoke test and image builds. Nothing scans dependencies or images, nothing proves where an image came from, and the owner (and the planner) can still push to `main` directly.

2026 has been a heavy year for CI supply-chain attacks: credential-stealing campaigns against GitHub Actions and npm, and maintainer account takeovers of popular packages. GitHub responded with safer `pull_request_target` defaults and a read-only cache for untrusted triggers. Practitioner guidance has converged on the same controls: actions pinned to full SHAs, read-only default tokens, no long-lived cloud secrets, signed provenance (SLSA), SBOMs, scanning, and policy checks at deploy time.

## Problem

Which checks must pass, at which stage, before a change reaches each environment, so that nothing unreviewed, unscanned or of unknown origin can run in staging or production?

## Decision

Every stage is a gate: if a check fails, the change stops there. No stage can be skipped, including by the owner, except the documented break-glass path below.

### Gate 1: pull request (every change, no exceptions)

- `main` accepts changes only through pull requests. Direct pushes are blocked for everyone, including the owner and the planner. Merges are squash-only with linear history and no force pushes.
- Required checks, all must be green before merge:
  - format, lint, type check, unit and integration tests, OpenAPI freshness (exists)
  - end-to-end smoke test on Compose (exists)
  - secret scan with gitleaks (exists), plus GitHub push protection
  - PR title in Conventional Commit form (exists)
  - **new:** dependency review (`actions/dependency-review-action`): fails on a new dependency with a high or critical vulnerability or a disallowed licence
  - **new:** CodeQL for TypeScript (`security-and-quality` queries); new high findings fail
  - **new:** workflow security lint with actionlint and zizmor: unpinned actions, template injection, excessive permissions and `pull_request_target` misuse fail
- Workflows default to `permissions: contents: read`; each job asks only for what it needs. Every third-party action is pinned to a full commit SHA; Dependabot updates the pins weekly in a grouped PR.

### Gate 2: build on `main` (once per commit)

- Images are built once, multi-arch, tagged `sha-<12>` (exists).
- **new:** an SBOM (SPDX) for each image, generated at build time.
- **new:** Trivy scans each image; a critical or high vulnerability with a fix available fails the build. Accepted exceptions live in `.trivyignore` with a reason and an expiry date.
- **new:** build provenance and the SBOM are attested with GitHub artifact attestations (`actions/attest-build-provenance`, Sigstore-backed), which meets SLSA Build Level 2 now and Level 3 once builds run in a reusable workflow.

### Gate 3: release (owner's yes, ADR-0023)

- **new:** the release workflow verifies each image's attestation (`gh attestation verify --repo SuhaasNv/fleetos`) before it adds a version tag. An image without valid provenance from this repository's CI cannot be released.
- **new:** GitHub immutable releases are switched on, so a published release and its tag cannot be changed or moved.
- `v*` tags can never be moved or deleted (tag ruleset). GitHub does not let a personal-account repository exempt the release workflow from a tag-creation rule, so creation is not restricted by a rule: only the owner and the release workflow have write access, and every tag still needs the owner's yes. Revisit if the repository moves to an organisation.

### Gate 4: deploy (from Sprint 10, when the cluster exists)

- Pull-based GitOps with Argo CD: the cluster pulls from `deploy/envs/<env>`. CI never holds cluster credentials.
- Kyverno admission policy `verifyImages` in every namespace: only images from `ghcr.io/suhaasnv/fleetos/*`, referenced by digest, with a valid attestation from this repository's workflow. Anything else is rejected by the cluster itself.
- dev follows `main` automatically; staging only accepts `-rc.N` digests and production only final digests, each through a promotion PR the owner merges (GitHub environments `staging` and `production` require the owner).
- Production rollouts are progressive (Argo Rollouts canary for booking and payment, blue-green for the gateway and frontends) with automatic rollback when error rate or latency breaches the SLO during analysis.
- Cloud credentials for CI (Terraform, Spaces) are short-lived OIDC tokens where the provider supports it; otherwise scoped tokens in GitHub environment secrets, rotated every 90 days.

### Continuous checks (outside the pipeline)

- Weekly OpenSSF Scorecard run; the score is tracked in the sprint review.
- Weekly Trivy rescan of the images currently released, because new vulnerabilities appear after build.
- DORA metrics (deployment frequency, lead time, change failure rate, time to restore) reported at each sprint review from Sprint 10.

### Break-glass

When production is down and the pipeline itself is broken, the owner may merge with a failing non-security check by adding the `break-glass` label. The reason is written in the PR, and a follow-up issue to restore the check is opened the same day. Security gates (secret scan, Trivy critical, attestation verification, Kyverno) have no break-glass.

### When each part lands

| When | What |
|---|---|
| Sprint 4 (now) | PR-only `main` ruleset, `v*` tag ruleset, immutable releases, dependency review, actionlint and zizmor |
| Sprint 5 | CodeQL, Trivy image scan, SBOM, artifact attestations, attestation check in the release workflow, Scorecard |
| Sprint 10 | Argo CD, Kyverno `verifyImages`, promotion PRs, OIDC or rotated tokens for DigitalOcean |
| Sprint 11 | Argo Rollouts canary and blue-green with automatic rollback |

## Alternatives considered

| Option | Why not |
|---|---|
| Environment branches (`dev`, `staging`, `main` = prod) | Owner chose trunk plus environment folders on 2026-12-03: branches drift, promotion needs merges or cherry-picks, and a merge can produce a build that was never tested |
| Cosign keys managed by us | GitHub artifact attestations give the same Sigstore signatures without a key to store or rotate |
| Snyk or another paid scanner | Trivy, CodeQL and dependency review are free for public repositories and cover the same ground at this size |
| StepSecurity Harden-Runner (egress control on runners) | Useful, but a new third-party dependency in every job; revisit in Sprint 10 if self-hosted runners appear |
| Push-based deploys from CI (`kubectl apply`) | Puts cluster credentials in CI, which is exactly what 2026's credential-stealing attacks targeted |

## Consequences

- The planner stops pushing to `main`: every change, including docs, goes through a PR and waits for green checks. The owner's yes is still needed for each push, and merging becomes a separate yes.
- CI gets slower (CodeQL adds a few minutes per PR); Turborepo caching and path filters keep the rest fast.
- Some builds will fail on vulnerabilities in base images or dependencies we did not change; fixing or documenting them becomes regular sprint work.

## Trade-offs

Strict gates and PR-only `main` add friction to a one-person project, but they are the point of the exercise: the pipeline is meant to behave like a production team's, and the controls are free on a public repository.

## Sources

- [GitHub: Disrupting supply chain attacks on npm and GitHub Actions](https://github.blog/security/supply-chain-security/disrupting-supply-chain-attacks-on-npm-and-github-actions/)
- [Argo CD Git branching strategy for GitOps (2026)](https://oneuptime.com/blog/post/2026-02-26-argocd-git-branching-strategy-gitops/view)
- [GitOps promotion patterns (Cloudogu)](https://platform.cloudogu.com/en/blog/gitops-repository-patterns-part-4-promotion-patterns/)
- [Akuity: GitOps best practices](https://akuity.io/blog/gitops-best-practices-whitepaper)
- [SLSA specification](https://slsa.dev/)
- [GitHub artifact attestations](https://docs.github.com/en/actions/concepts/security/artifact-attestations)
