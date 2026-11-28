# FleetOS Documentation

Start here. Documents are grouped by the question they answer.

## Reading order for a reviewer

1. [Product vision](product/01-product-vision.md): what FleetOS is and what success means.
2. [Problem statement](product/02-problem-statement.md): why it exists and what makes it hard.
3. [Product scope](product/06-product-scope.md): the decisions that shape the domain, and what is out.
4. [Business workflows](requirements/business-workflows.md): how booking, payment, cancellation and recovery work.
5. [Non-functional requirements](requirements/non-functional-requirements.md): how well it must work, and how that is measured.

## Map

| Folder | Question it answers | Contents |
|---|---|---|
| `product/` | Who is it for and why? | Vision, problem, stakeholders, personas, journeys, scope, glossary, [user pain-point research](product/08-user-pain-points-research.md) |
| `requirements/` | What must it do, and how well? | BRD, PRD, functional and non-functional requirements, business rules, use cases, workflows, [admin dashboard](requirements/admin-dashboard.md), [AI assistant](requirements/ai-assistant.md), constraints, risks, metrics, acceptance criteria |
| `project/` | How is the work run? | Ways of working (DoR, DoD), roadmap, sprint pages, [project brief summary](project/project-brief.md) |
| `engineering/` | How does code reach production? | [Environments](engineering/environments.md): local, ephemeral, dev, staging, production. [Delivery strategy](engineering/delivery-strategy.md): branching, commits, versioning, rollouts, rollback, supply chain |
| `design/` | What should it look like? | [Inspiration board](design/inspiration/README.md), [design directions](design/directions/README.md), [design tokens](design/tokens.md) |
| `architecture/` | How is it built? | [Context](architecture/01-system-context.md), [containers](architecture/02-containers.md), [boundaries](architecture/03-service-boundaries.md), [data model](architecture/04-data-model.md), [events](architecture/05-events.md), [sequences](architecture/06-sequences.md), [components](architecture/07-components.md) |
| `adr/` | Why was it built that way? | [Architecture Decision Records](adr/README.md) 0001 to 0019 |
| `api/` | How do I call it? | [API conventions and catalogue](api/README.md), OpenAPI drafts |
| `diagrams/` | Shared diagram sources | Mermaid or PlantUML sources used by several documents |
| `security/` | What could go wrong on purpose? | [STRIDE threat model](security/threat-model.md), security assessment (later) |
| `testing/` | What evidence is there? | Test strategy, test reports with raw results |
| `sre/`, `runbooks/`, `incidents/` | How is it operated? | SLOs, runbooks, incident reports and postmortems (Sprint 11 onward) |

## How the requirement documents relate

```mermaid
flowchart LR
    PS[Problem statement] --> BRD
    BRD[BRD<br/>business needs BR-nn] --> PRD[PRD<br/>epics and features]
    PRD --> FR[Functional requirements<br/>FR-xxx-nnn]
    BRD --> NFR[Non-functional requirements<br/>NFR-xxx-nnn]
    RULES[Business rules<br/>RULE-nn] --> FR
    FR --> AC[Acceptance criteria]
    NFR --> AC
    AC --> NOTION[Notion stories<br/>US-nnn]
    NOTION --> CODE[Code and tests]
```

- The **BRD** says what the business needs and why.
- The **PRD** says what product meets that need and how it feels to use.
- **Functional requirements** say what the system does, one testable statement each.
- **Non-functional requirements** say how well, with a measurement boundary for every number.
- **Business rules** hold the policies (hold time, refund tiers) that change for business reasons.

## Conventions

- Diagrams are Mermaid, so they render on GitHub and in most editors and live next to the text they explain.
- IDs (BR, FR, NFR, RULE, PD, R, UC, WF) are stable. A withdrawn item is marked, never deleted or renumbered.
- Every document has a status and a last-updated date.
- Claims about performance or reliability link to evidence in `testing/`. Without evidence they are labelled as targets.
