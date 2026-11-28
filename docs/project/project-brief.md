# Project Brief (summary)

| | |
|---|---|
| Status | Reference. Summary of the owner's master brief given on 2026-11-28 |
| Related | [Roadmap](roadmap.md) · [Vision](../product/01-product-vision.md) · [PROJECT_STATUS](../../PROJECT_STATUS.md) |

Other documents cite "the brief" and its section numbers. This page records what each section requires so those references can be checked. The owner holds the full text; if anything here conflicts with it, the full text wins and this page is corrected.

| § | Topic | What it requires |
|---|---|---|
| 1 | Role and principles | Senior architect, engineer, DevOps and SRE behaviour; DDD boundaries; SOLID and clean architecture without over-engineering; every important decision justified; failures, retries, concurrency and consistency treated as first-class; no claim of production readiness without evidence |
| 2 | Product | FleetOS rental marketplace and fleet management; customers, fleet operators, platform admins; the capability lists for the customer app, fleet dashboard and admin dashboard |
| 3 | Services | Identity, Fleet, Booking, Payment, Notification services plus a NestJS API gateway; responsibilities and data ownership for each; Argon2id, refresh-token rotation with reuse detection, rate limiting; no double bookings via PostgreSQL transactions, locking and constraints; simulated payment provider behind an adapter; idempotency, webhook signatures, reconciliation; notification failures never fail a booking or payment |
| 4 | Stack | React 19, strict TypeScript, Vite, Tailwind, React Router, TanStack Query, React Hook Form, Zod; NestJS, REST, OpenAPI, one ORM chosen consistently, Jest, Supertest; PostgreSQL (one container locally, database per service), Redis, Redpanda, OpenSearch later; Docker Compose, Kubernetes, Helm, Terraform, GitHub Actions; OpenTelemetry, Prometheus, Grafana, Loki, Tempo or Jaeger, Sentry |
| 5 | Local constraints | MacBook Air M3 with OrbStack; ARM64 images; Compose profiles `core`, `messaging`, `observability`, `full`; documented resource use; no local Kubernetes early |
| 6 | Solutioning | Business and technical documentation lists; C4; Mermaid or PlantUML; ADRs with context, problem, decision, alternatives, consequences, trade-offs |
| 7 | NFR targets | 99.9% availability; p95 under 300 ms standard, under 500 ms booking creation; 1,000 simulated users; error rate under 0.5%; RTO 30 min; RPO 5 min; precise measurement boundaries; targets are not claims without load tests |
| 8 | Distributed systems | REST and Kafka-compatible events; versioned event envelope (ID, type, version, aggregate ID, timestamp, correlation ID, causation ID, payload); saga, outbox, idempotency, retries, DLQs, circuit breakers, tracing, locking, event versioning, graceful degradation, reconciliation; the 12-step booking and payment workflow and its failure handling, including payment succeeding while the confirmation is delayed |
| 9 | Methodology | Agile/Scrum, two-week sprints, backlog, stories, acceptance criteria, Definition of Ready and Done, vertical slices, project tracker |
| 10 | Roadmap | Twelve sprints from discovery to production hardening; changes only with a documented reason |
| 11 | Testing | Unit, integration, contract, E2E, load, stress, spike, soak, resilience, security testing; the mandatory failure scenarios; real recorded results only |
| 12 | CI/CD | Per-service pipelines from formatting to staging promotion; immutable tags and digests; rolling, blue-green and canary; rollback; no secrets in repos or images |
| 13 | Kubernetes and cloud | Kubernetes only after the core works; the listed Kubernetes features; Terraform; Azure (AKS, ACR, PostgreSQL, Blob Storage, Key Vault, networking, Monitor); cost awareness with a local alternative |
| 14 | SRE | SLIs, SLOs, error budgets, severity levels; application, infrastructure and business dashboards; runbooks, simulated incident reports, postmortems, capacity planning; chaos experiments that demonstrate recovery |
| 15 | Security | ASVS, OWASP API Top 10, STRIDE; authorisation down to the resource; the listed threats (BOLA, privilege escalation, token replay, webhook replay and others); threat model before production |
| 16 | Repository | Monorepo layout (`apps/`, `services/`, `packages/`, `infrastructure/`, `tests/`, `docs/`, `.github/`); each service owns its logic, data, migrations, tests and deployment config |
| 17 | Portfolio | Documentation set and an architecture walkthrough answering the ten questions below |
| 18 | Working style | Phase by phase; architecture before implementation; approval at gates; documentation kept current; complex concepts explained; never skip tests; maintainable code; honest AI use; `PROJECT_STATUS.md`; honesty about readiness levels |
| 19 | Start | Begin with Sprint 1 solutioning; no code until approved |

## Architecture walkthrough questions (§17)

These are the ten questions the walkthrough must answer (used by objective OBJ-7):

1. Why was the system designed this way?
2. Why are the services separated?
3. How does the booking workflow work?
4. How are distributed transactions handled?
5. How is consistency maintained?
6. How does the system scale?
7. How are failures detected?
8. How do services recover?
9. How does CI/CD work?
10. How is the system monitored?

## Additions from the owner after the brief (2026-11-28)

- Agile tracking in Notion (epics, stories, sprints).
- Argon2id emphasised as mandatory.
- Design inspiration board.
- Branching, versioning and rollout strategies based on current practice.
- Three environments: dev, staging, production.
- A full admin dashboard specification.
- An AI assistant that makes users' lives easier.
- Research into real user pain points, and an adversarial review of all documents.
- Answers to Q1 to Q20 (2026-11-28): SGD with 9% GST; 15-minute hold; refund tiers kept; 7-year anonymised retention; 16 GB RAM; 25+ hours a week; **DigitalOcean Kubernetes** for hosting instead of Azure (Railway was chosen first, then replaced the same day); public `fleetos` repository; AI assistant in Sprints 8 and 9 as a sixth service with a $25 monthly cap; admin permission groups and MFA; commit scopes and extra types; dev auto-deploys and starts in Sprint 3; production always on from Sprint 12; six front-end design directions to choose from.
