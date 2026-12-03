# Architecture Decision Records

An ADR records one significant decision: the situation, the options, what was chosen and what it costs. ADRs are numbered, never renumbered, and never edited after acceptance except to change their status; a changed decision gets a new ADR that supersedes the old one.

**Statuses**: Proposed → Accepted (owner approval, gate G2) → Superseded or Deprecated.

| # | Title | Status |
|---|---|---|
| [0001](0001-record-architecture-decisions.md) | Record architecture decisions | Accepted |
| [0002](0002-microservices-by-business-capability.md) | Six services and a gateway, split by business capability | Accepted |
| [0003](0003-nestjs-for-services.md) | NestJS and TypeScript for every service | Accepted |
| [0004](0004-postgresql-database-per-service.md) | PostgreSQL, one database per service | Accepted |
| [0005](0005-booking-concurrency-exclusion-constraint.md) | Prevent double bookings with a PostgreSQL exclusion constraint | Accepted |
| [0006](0006-transactional-outbox-and-idempotent-consumers.md) | Transactional outbox and idempotent consumers | Accepted |
| [0007](0007-booking-payment-saga-orchestration.md) | Booking orchestrates the booking and payment saga | Accepted |
| [0008](0008-redpanda-and-event-contracts.md) | Redpanda for events, with versioned JSON Schema contracts | Accepted |
| [0009](0009-redis-usage.md) | Redis only for speed and coordination, never for truth | Accepted |
| [0010](0010-prisma-orm-and-zod-validation.md) | Prisma for data access, raw SQL where PostgreSQL features matter, Zod for validation | Accepted |
| [0011](0011-pnpm-turborepo-monorepo.md) | pnpm workspaces and Turborepo for the monorepo | Accepted |
| [0012](0012-authentication-tokens.md) | Asymmetric JWT access tokens, rotating opaque refresh tokens | Accepted |
| [0013](0013-docker-compose-locally.md) | Docker Compose with profiles for local development | Accepted |
| [0014](0014-digitalocean-kubernetes-hosting.md) | DigitalOcean Kubernetes for dev, staging and production | Accepted |
| [0015](0015-gitops-argo-cd-helm.md) | GitOps with Argo CD and Helm | Accepted |
| [0016](0016-secrets-sealed-secrets.md) | Sealed Secrets for cluster secrets | Accepted |
| [0017](0017-gateway-api-ingress.md) | Kubernetes Gateway API with Envoy Gateway and cert-manager | Accepted |
| [0018](0018-assistant-service.md) | A separate Assistant service, using the Claude API with the user's own permissions | Accepted |
| [0019](0019-read-models-for-admin-and-analytics.md) | Read models for admin views, analytics and audit without extra services | Accepted |
| [0020](0020-argon2id-parameters.md) | Argon2id parameters from a benchmark: 192 MiB, 2 iterations, parallelism 1 | Accepted |
| [0021](0021-google-sign-in.md) | Google sign-in with OpenID Connect, handled by Identity | Accepted |
| [0022](0022-vehicle-photo-storage.md) | Vehicle photos: local files now, DigitalOcean Spaces with the cluster | Proposed |
| [0023](0023-release-tags-and-environments.md) | Release tags, release candidates and what each environment runs | Accepted |
| [0024](0024-strict-ci-cd-gates.md) | Strict CI/CD gates from pull request to production | Accepted |

## Template

```markdown
# NNNN. Title

| | |
|---|---|
| Status | Proposed / Accepted / Superseded by NNNN |
| Date | YYYY-MM-DD |
| Requirements | IDs this decision serves |

## Context
## Problem
## Decision
## Alternatives considered
## Consequences
## Trade-offs
```
