# Risk Register

| | |
|---|---|
| Status | Draft v0.1, reviewed at every sprint review |
| Last updated | 2026-11-28 |
| Related | [Constraints and assumptions](constraints-and-assumptions.md) · [NFRs](non-functional-requirements.md) |

**Scoring**: Likelihood (L) and Impact (I) from 1 (low) to 5 (high). Score = L × I. 15 or more is **high** (red), 8 to 14 **medium**, below 8 **low**. Owner is the role responsible for the mitigation; in a solo project that is always the project owner wearing that hat.

## Summary heat map

```mermaid
quadrantChart
    title Risks by likelihood and impact
    x-axis Low likelihood --> High likelihood
    y-axis Low impact --> High impact
    quadrant-1 Act now
    quadrant-2 Plan mitigation
    quadrant-3 Accept and watch
    quadrant-4 Reduce likelihood
    R-01 Scope: [0.8, 0.8]
    R-02 Over-engineering: [0.7, 0.7]
    R-03 Double booking: [0.4, 0.95]
    R-04 Payment mismatch: [0.5, 0.9]
    R-05 Dual write: [0.55, 0.85]
    R-06 Distributed monolith: [0.5, 0.7]
    R-07 Local resources: [0.65, 0.5]
    R-08 Sprint 7 overload: [0.75, 0.65]
    R-09 Docs drift: [0.7, 0.5]
    R-10 BOLA: [0.5, 0.85]
    R-11 Token theft: [0.35, 0.8]
    R-12 Secrets leak: [0.3, 0.85]
    R-13 Cloud cost: [0.45, 0.55]
    R-14 Unexplained code: [0.6, 0.7]
```

## Register

| ID | Category | Risk (cause, event, effect) | L | I | Score | Mitigation | Contingency | Owner | Status |
|---|---|---|---|---|---|---|---|---|---|
| R-01 | Delivery | The brief is very large for one person in 12 sprints, so late sprints are rushed and quality drops | 4 | 4 | **16** | MoSCoW priorities; vertical slices; cut *Should* and *Could* before *Must*; sprint goal per sprint | Re-plan the roadmap with a documented reason; move hardening items to a 13th sprint | Product owner | Open |
| R-02 | Architecture | Patterns are added for show (CQRS, event sourcing, gRPC) and slow delivery without solving a real problem | 4 | 4 | **16** | Every pattern needs a requirement and an ADR; "Do not add" list in ADRs | Remove the pattern; record the lesson | Architect | Open |
| R-03 | Correctness | Concurrent requests confirm two overlapping bookings for one vehicle | 2 | 5 | 10 | Database-level exclusion constraint; concurrency test F-01 in CI; nightly integrity check | Incident runbook: contact customers, rebook, refund | Booking engineer | Open |
| R-04 | Correctness | Payment succeeds but booking is not confirmed (or the reverse) and nobody notices | 3 | 5 | **15** | Outbox, idempotent consumers, saga timeouts, RULE-08, reconciliation every 5 minutes, alert on unresolved mismatch | Manual resolution via the admin timeline | Payment engineer | Open |
| R-05 | Correctness | A service writes its database and publishes an event separately, so one succeeds and the other fails (dual write) | 3 | 5 | **15** | Transactional outbox in every publishing service; code review checklist item | Reconciliation jobs repair state | Architect | Open |
| R-06 | Architecture | Services call each other synchronously in long chains and must be deployed together (distributed monolith) | 3 | 4 | 12 | NFR-REL-006 (at most two synchronous hops); local copies of reference data via events; contract tests | Merge services that cannot be separated (ADR) | Architect | Open |
| R-07 | Environment | Five services, three frontends and infrastructure exceed the laptop's memory | 4 | 3 | 12 | Compose profiles; run only needed services; resource limits; measure in Sprint 2 | Run observability on demand; use a remote dev box for load tests | DevOps | Open |
| R-08 | Delivery | Sprint 7 (payments, notifications, broker, outbox, saga) is overloaded | 4 | 4 | **16** | Broker and outbox moved to Sprint 5 (ADJ-9); Notification service skeleton in Sprint 3 | Move pickup reminders and some emails to Sprint 8 | Product owner | Open |
| R-09 | Quality | Documentation stops matching the code | 4 | 3 | 12 | Docs update in the Definition of Done; OpenAPI checked in CI; diagrams reviewed at sprint review | Docs-fix sprint task | Architect | Open |
| R-10 | Security | An endpoint checks the role but not ownership, so one customer or operator reads another's data (BOLA) | 3 | 5 | **15** | Ownership check in the application layer of every service; per-endpoint negative tests (NFR-SEC-005); threat model | Incident runbook; audit-log investigation | Security | Open |
| R-11 | Security | A refresh token is stolen and replayed | 2 | 4 | 8 | Rotation with reuse detection; HttpOnly cookie; short access tokens; session list and revoke | Revoke all sessions for the user; security email | Security | Open |
| R-12 | Security | A secret is committed or baked into an image | 2 | 5 | 10 | `.env` ignored; secret scanning in CI and pre-commit; Sealed Secrets in Git and GitHub environment secrets for CI | Rotate the secret; purge history; record incident | DevOps | Open |
| R-13 | Financial | DigitalOcean costs more than estimated (extra nodes, observability memory, always-on production) | 3 | 3 | 9 | Budget alert on the account; staging scaled down when idle; Grafana Cloud free tier as fallback for observability; actual cost recorded each sprint | Remove the staging node; move observability to Grafana Cloud | DevOps | Open |
| R-14 | Learning | Generated code is accepted without being understood, defeating the learning goal | 3 | 4 | 12 | Explanation required for non-trivial code; owner reviews each PR; walkthrough in Sprint 12 | Rewrite sessions for unclear modules | Product owner | Open |
| R-15 | Performance | Argon2id hashing under a burst of logins exhausts CPU or memory | 3 | 3 | 9 | Bounded hashing pool; login rate limits; benchmark in Sprint 3 | Scale Identity replicas; lower concurrency limit | Identity engineer | Open |
| R-16 | Reliability | Redpanda on one node loses data or is unstable on the laptop | 2 | 3 | 6 | Outbox means the database remains the source; events can be republished | Reset the local broker; republish from outbox | DevOps | Open |
| R-17 | Correctness | Time zones and daylight saving produce wrong rental periods or prices | 3 | 4 | 12 | UTC storage, IANA zones, tests across DST changes (RULE-06) | Data fix and customer notification | Booking engineer | Open |
| R-18 | Correctness | Floating-point rounding creates wrong prices or refunds | 2 | 4 | 8 | Integer minor units (RULE-20); property-based tests for pricing | Reconciliation report flags mismatches | Booking engineer | Open |
| R-19 | Reliability | Hold expiry job falls behind, blocking vehicles | 2 | 3 | 6 | Expired holds never block (RULE-10); job lag metric and alert | Run job manually | Booking engineer | Open |
| R-20 | Product | The design looks generic or unfinished, weakening the portfolio | 3 | 3 | 9 | Design system first; owner picks visual direction before Sprint 3 UI; polish sprint (Sprint 8) | Extra polish pass in Sprint 12 | Product owner | Open |
| R-21 | Delivery | Library or tool versions change during the project (NestJS, React, Prisma) and break builds | 2 | 3 | 6 | Pinned versions; Renovate or Dependabot with CI | Pin back, upgrade in a planned task | DevOps | Open |
| R-23 | Security | Text written by customers (refund reasons, reviews, notes) steers the AI assistant's summaries or tries to make it leak data | 3 | 4 | 12 | Original text always shown beside summaries; tools return masked data with the user's own permissions; no AI-made links or images; injection cases in the evaluation set (FR-AI-017) | Turn the assistant off with its flag (FR-AI-014) | Security | Open |
| R-24 | Delivery | Sprints 2 and 3 fall over Christmas and New Year, so foundation and identity slip | 4 | 3 | 12 | Planned at half capacity (roadmap section 1); Must items only | Move Should items to the backlog | Product owner | Open |
| R-25 | Delivery | Running Kubernetes from Sprint 3 (cluster upgrades, ingress, certificates, secrets, operators) takes time away from features | 3 | 3 | 9 | Minimal Helm chart until Sprint 10; managed control plane; Argo CD for drift; Terraform for repeatable rebuilds | Pause hosted dev and use CI-only environments until Sprint 10 | DevOps | Open |
| R-22 | Honesty | Performance numbers from the laptop are presented as production figures | 2 | 4 | 8 | NFR ground rules; every report names its environment | Correct the README and note it | Product owner | Open |

## Review log

| Date | Change |
|---|---|
| 2026-11-28 | Register created (22 risks) |
| 2026-11-28 | R-08 mitigation updated (ADJ-9); R-23 and R-24 added after the design review |
| 2026-11-28 | R-13 and R-25 rewritten for DigitalOcean hosting (Railway plan replaced) |
