# Project Status

| | |
|---|---|
| Last updated | 2026-11-30 |
| Current phase | Implementation: Sprint 4 (Fleet management) planned |
| Current sprint | Sprint 3 closed 2026-11-30 (review and retro in [Sprint 3](docs/project/sprint-03.md)). Sprints 1 to 3 done; [Sprint 4 plan](docs/project/sprint-04.md) waiting for the owner's go |
| Next gate | G3 before Sprint 5 (broker). DigitalOcean cluster deferred to Sprint 10, after a working MVP (ADJ-14, owner decision 2026-11-29). **G2 approved 2026-11-28** |
| Readiness level | Local development: identity, gateway and notification services plus the customer web app run end to end on Docker Compose; CI green on GitHub. No hosted environment (cluster deferred to Sprint 10). |

## Completed

- 2026-11-28: **Gate G1 approved.** Sprint 1 closed with review and retrospective. Sprint 2 started: [plan](docs/project/sprint-02.md), [system context](docs/architecture/01-system-context.md), [containers](docs/architecture/02-containers.md), [service boundaries](docs/architecture/03-service-boundaries.md), [ADRs 0001 to 0007](docs/adr/README.md) (microservices, NestJS, PostgreSQL per service, booking concurrency, outbox, saga).
- 2026-11-28: Visual direction changed to **H Navy Studio** (PD-15). ADRs 0008 to 0019 (events, Redis, Prisma and Zod, monorepo, tokens, Compose, DigitalOcean Kubernetes, GitOps, Sealed Secrets, Gateway API, assistant service, read models) and [ERDs for all six services](docs/architecture/04-data-model.md).
- 2026-11-28: [API contracts](docs/api/README.md) (conventions, error codes, endpoint catalogue, OpenAPI drafts for booking and payment), [event contracts](docs/architecture/05-events.md) and [sequence diagrams](docs/architecture/06-sequences.md) for the five critical flows.
- 2026-11-28: [STRIDE threat model](docs/security/threat-model.md), [component diagrams](docs/architecture/07-components.md) and [design tokens](docs/design/tokens.md) with measured contrast. **Sprint 2 Part A complete. Gate G2 approved by the owner on 2026-11-28; ADRs 0002 to 0019 accepted.**
- 2026-11-28: Logo concepts A Booked F, B Key tag, C The bay (`docs/design/brand/logo-concepts/`); BMW M4 photo cut out with macOS Vision and placed in direction H's hero with logo A.
- 2026-11-30: **Sprint 3 done**: identity and authentication (Argon2id, rotating refresh tokens, throttling, reset), gateway, notification minimum, customer web with the sky-card sign-in and animated verified badge, Google sign-in (ADR-0021), roles and permissions, admin TOTP with recovery codes, your sessions and the account page. 263 backend and 33 web tests; verified end to end; pushed with the owner's yes, CI green. See [Sprint 3](docs/project/sprint-03.md).
- 2026-11-29: **Sprint 2 Part B foundation built locally** (B2 to B6): pnpm + Turborepo monorepo, empty identity-service, CI workflows, Docker Compose profiles with measured memory, Terraform skeleton (never applied), Helm chart and GitOps layout. See [Sprint 2](docs/project/sprint-02.md#part-b-verification-2026-11-29-local). GitHub environments `dev`, `staging`, `production` set up (B7; staging and production need the owner's approval). Pushed on 2026-11-29 to the public repository [SuhaasNv/fleetos](https://github.com/SuhaasNv/fleetos) with the owner's yes.
- 2026-11-28: Owner chose logo **A Booked F**. [Logo kit and guidelines](docs/design/brand/README.md): symbol, small-size cut, horizontal, stacked, wordmark and reversed lockups, one-colour variants, web icon set, presentation board. 14 car photos identified and cut out ([cars](docs/design/photos/cars/README.md)); direction H now shows real cars.

- 2026-11-28: Sprint 1 requirements pack in `docs/` (29 deliverables, see [Sprint 1](docs/project/sprint-01.md)):
  - Product: vision and objectives, problem statement, stakeholders, five personas, five journey maps, scope with decisions PD-01 to PD-08, glossary, user pain-point research.
  - Requirements: BRD (BR-01 to BR-20), PRD (epics E1 to E14), functional requirements, NFRs with measurement boundaries and eleven failure scenarios, 44 business rules, use cases, workflows with booking, payment and refund lifecycles, admin dashboard specification, AI assistant specification, constraints and assumptions, 24 risks, success metrics, acceptance criteria.
  - Engineering: environments (local, ephemeral CI, dev, staging, production) and delivery strategy (branching, commits, versioning, rollouts, rollback, supply chain).
  - Project: ways of working (Notion structure, Definition of Ready and Done), roadmap v0.3 (12 sprints, capacity-checked), project brief summary, Sprint 1 page, design inspiration board.
- 2026-11-28: Notion workspace "FleetOS" (private page): Sprints 1 to 12, Epics E1 to E14, Backlog of 47 items, sprint board view.
- 2026-11-28: Owner answered Q1 to Q20. Biggest changes: 25+ hours a week, AI assistant back in Sprints 8 and 9, hosted dev from Sprint 3. Hosting was first set to Railway, then changed the same day to **DigitalOcean Kubernetes** after a cost and capability comparison. Roadmap v0.3 and environments v0.3 written.
- 2026-11-28: User pain-point research from Reddit (via Agent Reach) and 2026 AI-support surveys. X was not searched because it needs a signed-in session.
- 2026-11-28: Front-end design canvas with eight directions (A to F original, G and H adapted from the owner's two favourite references), anti-slop audit applied; copies in `docs/design/directions/`.
- 2026-11-28: Adversarial design review (Plan Roaster) of every document: 29 findings, 4 critical. Fixes applied the same day; see "Design review" below.

## Design review (2026-11-28)

Verdict before fixes: "not ready for G1". After fixes, the critical and high findings are resolved in the documents. The owner later kept the cuts and moved the AI assistant back into Sprints 8 and 9 (see owner decisions).

| # | Finding | Fix |
|---|---|---|
| 1 | Plan did not fit one person's capacity; Sprint 9 hugely overloaded | Roadmap v0.2: capacity section, half-capacity holiday sprints, Sprint 9 cut to counter and core admin, admin extras demoted, AI moved to a proposed Sprint 13 with a smaller Tier 1, post-roadmap backlog (ADJ-10, ADJ-11) |
| 2 | Reconciliation would have refunded 0% and 50% cancellations in full | New "settled payment" definition (glossary); UC-51, FR-PAY-013, NFR-CON-002, OBJ-2, BR-05 and success metrics rewritten |
| 3 | A timed-out attempt plus a retry could charge twice | One attempt in progress per booking; daily attempt cap; reconciliation refunds duplicate charges (RULE-13, FR-PAY-013, new acceptance scenarios) |
| 4 | "Check and hold in one transaction" impossible while maintenance lived in Fleet | Booking owns every calendar block, maintenance included; Fleet creates blocks through a synchronous call; status flags arrive by event with a stated race policy (RULE-07, RULE-33, FR-FLT-014, glossary) |
| 5 | Lifecycle table missed transitions and actors | Added `PAYMENT_FAILED → CONFIRMED`, one row per cancellation actor; failed document checks are no-shows; only operator admins cancel with a refund |
| 6 | A database constraint cannot use `now()`, so stale holds would block | The hold transaction expires stale overlapping holds before inserting (RULE-10, FR-BKG-005, FR-BKG-006) |
| 7 | Late confirmation could surprise a customer who had moved on | RULE-08 confirms only if pickup is at least 2 h away and the customer has no other booking for the period |
| 8 | Policy changes would rewrite refunds on existing bookings | The cancellation policy version is stored on each booking (RULE-22) |
| 9 | Search in Sprint 5 needed events that arrived in Sprint 7 | Redpanda and the outbox moved to Sprint 5 (ADJ-9) |
| 10 | Late returns, breakdowns and extensions were missing | Overrun conflict rule and alert (RULE-44, FR-BKG-025), replacement vehicle (FR-BKG-022), extension and date change as later items (FR-BKG-026, 027) |
| 11 | AI assistant open to manipulated summaries, link exfiltration and PII bypass | FR-AI-017, masked tool data, safety rows, NFR-REL-006 exception for assistant tool calls |
| 12 | Append-only audit log kept personal data forever | Pseudonymous IDs in audit rows, 7-year retention for financial entries, no PII in events (NFR-SEC-011, NFR-PRIV-003) |
| 13 | Canary percentages and rollback commands were technically wrong | Replica-based steps explained, traffic routing named, canary moved post-roadmap, rollback by `git revert` |
| 14 | 99.9% claimed "measured" in a production that runs only briefly | Labelled a target; reports state their measured window |
| 15 to 29 | Standards (NIST SP 800-63B-4: 15-character passwords; ASVS 5.0), session revocation, MFA-only step-up, operator-admin MFA, hold and card-testing abuse limits, daylight-saving charged days, measurement boundaries, traceability, refund lifecycle and idempotency, environment contradictions, over-engineering, refund tier boundaries plus a 30-minute free cancellation, holidays, status inconsistencies, commit format, last-admin test, refresh races, raw webhook body, photo metadata, cookie names | All applied in the relevant documents |

Not changed on purpose: the default AI model (Claude Opus 5.5) stays until evaluations give cost and quality numbers; the choice is the owner's (Q18). The four-eyes refund rule stays a *Should* with its one-admin limitation documented.

## Pending

- [ ] Save the five inspiration images into `docs/design/inspiration/` with the file names listed there.
- [ ] Create the git repository and the public GitHub repository `fleetos` (Sprint 2, needs the owner's yes to push).

## Owner decisions (2026-11-28)

| # | Question | Decision | Applied in |
|---|---|---|---|
| Q1 | Currency and tax | SGD with 9% GST | RULE-19, A-01 |
| Q2 | Hold time | 15 minutes | RULE-11 |
| Q3 | Cancellation tiers | 48h+ 100%, 24 to under 48h 50%, under 24h 0%, plus 100% within 30 minutes of confirming | RULE-22 |
| Q4 | Retention after account deletion | 7 years, anonymised | RULE-40 |
| Q5 | Laptop RAM | 16 GB | A-03 |
| Q6 | Weekly hours | 25 or more (about 50 per sprint) | A-04, roadmap |
| Q7 | Cloud | **DigitalOcean**: Kubernetes (DOKS, Singapore), Terraform, Argo CD, Managed PostgreSQL for production; about $65 a month until Sprint 9 and $125 to $135 from Sprint 12 (Railway was chosen first, then replaced) | Environments v0.4, C-04, ADJ-12 |
| Q8 | GitHub | Public repository `fleetos` | A-06, DS-5 |
| Q9 | Product shape | Multi-operator marketplace, specific-vehicle booking | PD-01, PD-02 |
| Q10 | Roadmap adjustments | Accepted | Roadmap |
| Q11 | Commits | Optional scope plus `build`, `ci`, `test`, `chore` (FleetOS only) | Delivery strategy, ways of working |
| Q12 | Visual direction | **H Navy Studio (light)**: Manrope, navy on white and pale blue-grey panels, segmented nav, filter panel, two-column car cards. G Showroom was chosen first and replaced the same day | [Design directions](docs/design/directions/README.md), PD-15 |
| Q13 | Dev deploys | Automatic on merge to `main`; staging and production always need a yes | Environments |
| Q14 | Hosted dev | From Sprint 3, with PR environments | Environments, roadmap |
| Q15 | Production uptime | Always on from Sprint 12 | Environments |
| Q16 | Assistant service | Sixth service approved | AI assistant, C-05 |
| Q17 | AI timing | Back inside the 12 sprints: customers Sprint 8, admins Sprint 9 | Roadmap ADJ-13 |
| Q18 | AI spend cap | $25 per month | NFR-AI-005 |
| Q19 | Admin groups and MFA | Accepted | Admin dashboard |
| Q20 | Design-review cuts | Kept; pull items back when a sprint finishes early | Roadmap ADJ-11 |

## Blockers

None. Every open question has a default, so Sprint 2 can start on approval even if some stay open.

## Technical and product decisions so far

| ID | Decision | Where |
|---|---|---|
| PD-01 to PD-08 | Specific-vehicle booking, multi-operator marketplace, platform collects payment, round trip, daily pricing, admin-onboarded operators, declared driver eligibility, 15-minute hold | [Scope](docs/product/06-product-scope.md) |
| PD-09 to PD-14 | Hold starts after sign-in, totals in search, visible countdown, honest "confirming" state, refund preview, three frontends | [PRD](docs/requirements/product-requirements.md) |
| C-10 | Argon2id for passwords, OWASP baseline, benchmarked in Sprint 3 | [NFR-SEC-001](docs/requirements/non-functional-requirements.md) |
| C-11 | Notion holds epics, stories and sprints; the repository holds requirements and DoR/DoD | [Ways of working](docs/project/ways-of-working.md) |
| RULE-42 | No charges beyond the quote (from user research) | [Business rules](docs/requirements/business-rules.md) |
| DS-1 to DS-5, ENV-1, ENV-2 | Proposed delivery and environment decisions | [Delivery strategy](docs/engineering/delivery-strategy.md), [Environments](docs/engineering/environments.md) |

Architecture decisions (microservices, NestJS, database per service, Redpanda, Redis, saga, outbox, Compose then Kubernetes, assistant service, admin read model) are Sprint 2 ADRs.

## Known issues

- X (Twitter) research not done: it needs a sign-in in the Agent Reach browser.
- Inspiration images are referenced but not yet saved in the repository.

## Next steps

1. Owner's go to start Sprint 4 (Fleet management) as planned in [Sprint 4](docs/project/sprint-04.md).
2. Owner decisions left open in the Sprint 3 review: block platform admins from the customer app, and whether promoted admins keep their customer role.
