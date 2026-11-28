# 0016. Sealed Secrets for cluster secrets

| | |
|---|---|
| Status | Accepted (gate G2, 2026-11-28) |
| Date | 2026-11-28 |
| Requirements | NFR-SEC-008, R-12, ADR-0015 |

## Context

With GitOps, everything the cluster runs comes from Git, including configuration. Secrets (database passwords, JWT signing keys, webhook secrets, the Claude API key) must never be readable in Git. DigitalOcean has no managed secrets vault comparable to Azure Key Vault.

## Problem

How do secrets reach the cluster through the GitOps flow without ever being stored in plain text?

## Decision

**Bitnami Sealed Secrets**: secrets are encrypted with the cluster controller's public key (`kubeseal`) and committed as `SealedSecret` resources; only the controller in the cluster can decrypt them into Kubernetes Secrets.

- One set of sealed secrets per environment; values are never shared between environments.
- The controller's private key is backed up, encrypted, outside the cluster (owner's password manager), so a rebuilt cluster can decrypt existing secrets; the backup procedure is part of the DR runbook.
- Kubernetes Secrets are encrypted at rest by DOKS; access is limited by RBAC to each service's own secrets.
- CI secrets (DigitalOcean token for Terraform, registry token) stay in GitHub environment secrets, scoped per environment.
- Secret scanning runs in CI and as a pre-commit hook.

## Alternatives considered

| Option | Why not |
|---|---|
| SOPS with age keys | Also good and provider-neutral; needs an Argo CD plugin or sidecar to decrypt, which is more setup |
| External Secrets Operator with a cloud vault | Best practice where a vault exists; on DigitalOcean it would mean adding a third-party vault (cost, another account) |
| Plain Kubernetes Secrets applied by hand | Breaks GitOps and leaves no audit trail |

## Consequences

- Secrets are reviewable as changes (which secret changed, by whom) without revealing values.
- Losing the controller key without a backup means re-creating every secret; hence the backup rule.

## Trade-offs

Rotating a secret means re-sealing and committing it; acceptable for a small number of secrets, and it leaves a clear history.
