# FleetOS

A distributed vehicle rental marketplace and fleet management platform.

> **Status: Sprint 1 of 12, discovery and solution architecture.** There is no application code yet. Everything below the "Planned architecture" heading is design intent, not a description of running software.

## What it is

Customers search for a specific vehicle at a rental location, see the final price for their dates, reserve it for 15 minutes while they pay, and manage the booking themselves. Rental operators list their fleets, schedule maintenance and run the pickup and return counter. Platform administrators onboard operators, handle refunds and watch the platform's health.

The engineering goal is to keep two promises under concurrency and partial failure:

1. **A vehicle is never confirmed twice for overlapping times.**
2. **Every successful payment ends in a confirmed booking or a refund, and nobody is charged twice.**

## Documentation

All documents are in [`docs/`](docs/README.md). Good starting points:

- [Product vision](docs/product/01-product-vision.md)
- [Problem statement](docs/product/02-problem-statement.md)
- [Product scope](docs/product/06-product-scope.md)
- [Business workflows](docs/requirements/business-workflows.md)
- [Non-functional requirements](docs/requirements/non-functional-requirements.md)
- [Roadmap](docs/project/roadmap.md)
- [Project status](PROJECT_STATUS.md)

## Planned architecture

To be designed and justified in Sprint 2 (C4 diagrams and ADRs). The brief sets these starting points:

| Part                 | Responsibility                                                                                                  | Data              |
| -------------------- | --------------------------------------------------------------------------------------------------------------- | ----------------- |
| API Gateway          | Routing, authentication, rate limiting, correlation IDs, API versioning                                         | none              |
| Identity service     | Accounts, Argon2id password hashing, JWT and rotating refresh tokens, RBAC                                      | PostgreSQL        |
| Fleet service        | Operators, vehicles, categories, locations, photos, maintenance                                                 | PostgreSQL        |
| Booking service      | Availability, pricing, booking lifecycle, holds and expiry, saga orchestration                                  | PostgreSQL, Redis |
| Payment service      | Payments, webhooks, refunds, idempotency, reconciliation                                                        | PostgreSQL        |
| Notification service | Event-driven email (Mailpit locally)                                                                            | PostgreSQL        |
| Assistant service    | AI assistant: conversations, tools that call the other services through the gateway with the user's permissions | PostgreSQL        |

Frontends: customer web, fleet dashboard, admin dashboard (React 19, TypeScript, Vite, Tailwind). Messaging: Redpanda. Local: Docker Compose on OrbStack. Hosting: DigitalOcean Kubernetes in Singapore (dev, staging and production namespaces), provisioned with Terraform and deployed by Argo CD from GitHub Actions builds. Observability: OpenTelemetry with Prometheus, Grafana, Loki and Tempo.

## Honesty about readiness

Every claim in this repository names its level: local development, tested staging, production-oriented design, or actual production deployment. Performance and reliability numbers appear only with a linked test report. No live payments are ever taken.

## Development

Requires Node 24 (`.nvmrc`) and pnpm 9 (`corepack enable` picks the pinned version).

```sh
pnpm install            # install all workspaces
pnpm build              # build everything (Turborepo)
pnpm lint               # ESLint
pnpm typecheck          # tsc --noEmit
pnpm test               # Jest
pnpm format:check       # Prettier (use `pnpm format` to fix)
pnpm check:deps         # dependency rule from ADR-0011
pnpm --filter @fleetos/identity-service dev   # run one service with reload
```

Commit and pull request titles follow Conventional Commits (checked by commitlint in CI).

Local port plan: gateway 4000, identity 4001, fleet 4002, booking 4003, payment 4004, notification 4005, assistant 4006. Each service reads `PORT` from the environment.
