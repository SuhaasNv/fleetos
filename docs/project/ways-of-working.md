# Ways of Working

| | |
|---|---|
| Status | Draft v0.1, awaiting owner review (Sprint 1) |
| Last updated | 2026-11-28 |
| Related | [Roadmap](roadmap.md) · [Sprint 1](sprint-01.md) · [Acceptance criteria](../requirements/acceptance-criteria.md) |

## 1. Where things live

| Artefact | Lives in | Why there |
|---|---|---|
| Epics, user stories, tasks, bugs, sprint boards | **Notion** (FleetOS workspace: Epics, Backlog, Sprints databases) | Owner decision. Boards, filters and status changes are easier there than in markdown |
| Requirements, rules, architecture, ADRs | `docs/` in the repository | They change with the code and are reviewed with it |
| Roadmap, Definition of Ready and Done, sprint goals and reviews | `docs/project/` | Stable reference that outlives any tool |
| Current status, blockers, next steps | `PROJECT_STATUS.md` | One page anyone can read first |
| Code-level work items (later) | GitHub Issues, linked from Notion stories | Commits and PRs can close them |

**Rule against duplication**: a user story's text and acceptance criteria live only in Notion. Repository documents refer to requirement IDs (FR-..., NFR-...) and Notion stories refer to the same IDs, so either side can be traced to the other without copying.

**Status lives in Notion** (owner decision, 2026-11-29): story and task progress is updated in the Notion backlog, not in markdown. Sprint files in `docs/project/` keep the goal, verification evidence, review and retrospective. Every project document is also copied into the Notion **Documents** database; the repository stays the versioned source, and a changed document is re-synced to Notion in the same change.

## 2. Notion structure

| Database | Key properties |
|---|---|
| **Epics** | Name, Epic ID (E1 to E14), Goal, Status, Target sprint, Requirements (text: FR/NFR IDs), Stories (relation) |
| **Backlog** (stories, tasks, bugs, spikes) | Title, Story ID (US-nnn), Type, Epic (relation), Sprint (relation), Status, Priority (MoSCoW), Points, Requirements, Acceptance criteria, Definition of Ready (checkbox) |
| **Sprints** | Name, Number, Dates, Goal, Status, Items (relation), Review notes, Retro notes |

Story statuses: `Backlog` → `Ready` → `In progress` → `In review` → `Done`, plus `Blocked`.

## 3. Sprint cadence (solo, adapted)

Two-week sprints. Ceremonies are kept but shortened for one person working with an AI assistant.

| Ceremony | When | Length | Output |
|---|---|---|---|
| Sprint planning | Day 1 | 45 min | Sprint goal, selected Ready stories, sprint page in Notion, `docs/project/sprint-NN.md` |
| Daily check-in | Each working session | 5 min | `PROJECT_STATUS.md` updated at the end of the session |
| Backlog refinement | Mid-sprint | 30 min | Next sprint's stories made Ready |
| Sprint review | Last day | 30 min | Demo script run end to end; acceptance criteria checked; risk register reviewed |
| Retrospective | Last day | 15 min | What worked, what didn't, one change for next sprint |

## 4. User story format

```
As a <persona or role>, I want <capability> so that <benefit>.

Requirements: FR-..., NFR-...
Acceptance criteria:
  Given ... When ... Then ...
Notes: edge cases, failure modes, security considerations
```

Stories are vertical slices: they cross UI, API, domain and database so each one is demonstrable. A pure backend story is allowed only when there is no user-facing part (for example the reconciliation job), and its demo is a test or a dashboard.

## 5. Estimation

Story points on a Fibonacci scale (1, 2, 3, 5, 8). Anything above 8 is split. Points are for planning the next sprint from past velocity, never a performance target. Spikes are time-boxed in hours instead.

## 6. Definition of Ready

A story can enter a sprint when:

- [ ] It follows the story format and names the persona or role.
- [ ] It links to its requirement IDs and epic.
- [ ] Acceptance criteria are written, including at least one failure or edge case.
- [ ] Security impact is noted (authentication, authorisation, personal data, money).
- [ ] Dependencies (other stories, services, ADRs) are done or in the same sprint.
- [ ] It is estimated at 8 points or less.
- [ ] Any API or event contract change is identified.

## 7. Definition of Done

A story is done only when every item holds. "Code was generated" is not done.

- [ ] Implementation complete and reviewed by the owner (pull request).
- [ ] Unit tests written and passing; relevant integration tests passing. Actual output read, not assumed.
- [ ] Acceptance criteria verified, automated where practical.
- [ ] OpenAPI and event contracts updated and matching the code.
- [ ] Security considerations handled (authorisation tests for any new endpoint).
- [ ] Structured logs with correlation ID, and metrics for new endpoints or consumers.
- [ ] Docker build succeeds; the change works in the Compose environment.
- [ ] CI pipeline green.
- [ ] UI changes checked at 375, 768 and 1280 px with no horizontal scroll, and keyboard accessible.
- [ ] Relevant documentation updated (requirements, diagrams, ADRs, README, `PROJECT_STATUS.md`).
- [ ] Notion story moved to Done with a link to the pull request.

## 8. Source control and approvals (from Sprint 2)

Full detail in the [delivery strategy](../engineering/delivery-strategy.md).

- Trunk-based: short-lived branches, pull requests into `main`, squash merge.
- Commit messages: `<type>(<optional scope>): <description>`. Release types `feat`, `fix`, `perf`, `refactor`, `docs`; non-release types `build`, `ci`, `test`, `chore` (owner decision Q11, FleetOS only). No AI attribution.
- Pushing, merging to `main`, tagging, releasing and deploying each need the owner's explicit yes at the time.
