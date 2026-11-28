# Sprint 1: Discovery and Solution Architecture

| | |
|---|---|
| Dates | 2026-11-30 to 2026-12-11 (work started 2026-11-28) |
| Status | **Done.** Gate G1 approved 2026-11-28 |
| Notion | FleetOS → Sprints → Sprint 1 |

## Sprint goal

> Agree what FleetOS is, who it serves, what it must do and how well, so that Sprint 2 can design the architecture against a stable, testable set of requirements.

No application code is written in this sprint.

## Deliverables

| # | Deliverable | Document | Status |
|---|---|---|---|
| 1 | Product definition and vision | [01-product-vision.md](../product/01-product-vision.md) | Draft |
| 2 | Problem statement | [02-problem-statement.md](../product/02-problem-statement.md) | Draft |
| 3 | Stakeholders | [03-stakeholders.md](../product/03-stakeholders.md) | Draft |
| 4 | User personas | [04-user-personas.md](../product/04-user-personas.md) | Draft |
| 5 | User journey maps | [05-user-journeys.md](../product/05-user-journeys.md) | Draft |
| 6 | Product scope | [06-product-scope.md](../product/06-product-scope.md) | Draft |
| 7 | Glossary (ubiquitous language) | [07-glossary.md](../product/07-glossary.md) | Draft |
| 8 | Business Requirements Document | [business-requirements.md](../requirements/business-requirements.md) | Draft |
| 9 | Product Requirements Document | [product-requirements.md](../requirements/product-requirements.md) | Draft |
| 10 | Functional requirements | [functional-requirements.md](../requirements/functional-requirements.md) | Draft |
| 11 | Non-functional requirements | [non-functional-requirements.md](../requirements/non-functional-requirements.md) | Draft |
| 12 | Business rules | [business-rules.md](../requirements/business-rules.md) | Draft |
| 13 | Use case diagrams and specifications | [use-cases.md](../requirements/use-cases.md) | Draft |
| 14 | Business workflows and lifecycles | [business-workflows.md](../requirements/business-workflows.md) | Draft |
| 15 | Business constraints and assumptions | [constraints-and-assumptions.md](../requirements/constraints-and-assumptions.md) | Draft |
| 16 | Risk register | [risk-register.md](../requirements/risk-register.md) | Draft |
| 17 | Success metrics | [success-metrics.md](../requirements/success-metrics.md) | Draft |
| 18 | Acceptance criteria | [acceptance-criteria.md](../requirements/acceptance-criteria.md) | Draft |
| 19 | Ways of working, Definition of Ready and Done | [ways-of-working.md](ways-of-working.md) | Draft |
| 20 | Roadmap | [roadmap.md](roadmap.md) | Draft |
| 21 | Backlog (epics, stories, sprints) | Notion: FleetOS (private page with Epics, Backlog, Sprints) | Created |
| 22 | Project status | [PROJECT_STATUS.md](../../PROJECT_STATUS.md) | Current |
| 23 | Delivery strategy (branching, versioning, rollouts) | [delivery-strategy.md](../engineering/delivery-strategy.md) | Proposed |
| 24 | Design inspiration board | [design/inspiration](../design/inspiration/README.md) | Collected; images to be saved |
| 25 | Environments (dev, staging, production) | [environments.md](../engineering/environments.md) | Proposed |
| 26 | Admin dashboard requirements | [admin-dashboard.md](../requirements/admin-dashboard.md) | Draft |
| 27 | AI assistant use cases and requirements | [ai-assistant.md](../requirements/ai-assistant.md) | Draft |
| 28 | User pain-point research | [08-user-pain-points-research.md](../product/08-user-pain-points-research.md) | Done |
| 29 | Project brief summary | [project-brief.md](project-brief.md) | Reference |

## Remaining work in this sprint

- Design review (Plan Roaster) of all documents: done 2026-11-28, 29 findings, fixes applied (see `PROJECT_STATUS.md`).
- Owner reviews every document and answers the open questions in `PROJECT_STATUS.md`.
- Apply review changes.
- Refine Sprint 2 stories to Ready.
- Sprint review and approval gate G1.

## Sprint review (2026-11-28)

| Item | Result |
|---|---|
| Sprint goal met | Yes. Requirements, rules, NFRs, workflows, risks, environments, delivery strategy, admin and AI specifications, user research and a design direction are agreed |
| Acceptance criteria | All met: deliverables exist; requirement IDs and links resolve (checked by script); every rule needing a decision has one (Q1 to Q20); backlog in Notion; owner approved |
| Changes requested | Hosting changed from Azure to Railway and then to DigitalOcean Kubernetes; AI assistant moved back into Sprints 8 and 9; 25+ hours a week; visual direction G Showroom, then H Navy Studio |
| Gate G1 decision | **Approved by the owner on 2026-11-28.** Sprint 2 started the same day, ahead of its planned dates |

## Retrospective

| Went well | Did not go well | One change for Sprint 2 |
|---|---|---|
| The adversarial review caught four critical problems (money settlement, duplicate charges, availability ownership, scope) before any code existed | The hosting decision changed twice in one day, which meant rewriting several documents | Decide infrastructure with a cost and capability comparison up front, and keep facts in one document that others link to |
| Real user research (Reddit) produced concrete rules such as "no charges beyond the quote" | The first plan was far over one person's capacity | Size every sprint against the 50-hour capacity before starting it |
| Seeing designs as artifacts made the visual decision fast | Some generated design copy invented facts (hours, addresses, specs) | Run the anti-slop check on every UI deliverable before showing it |
