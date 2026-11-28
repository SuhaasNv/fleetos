# 0001. Record architecture decisions

| | |
|---|---|
| Status | Accepted |
| Date | 2026-11-28 |
| Requirements | Brief section 6 (ADRs), OBJ-7 |

## Context

FleetOS is built by one person over twelve sprints and must be explainable to reviewers who were not there. Decisions made in Sprint 2 will be questioned in Sprint 11, by the owner as much as by anyone.

## Problem

Without a record, the reasons behind a decision are lost, decisions get re-argued, and documentation drifts from what was actually chosen.

## Decision

Every significant architectural decision gets an ADR in `docs/adr/`, using the template in the [index](README.md), with alternatives and trade-offs. "Significant" means: hard to reverse, affects more than one service, or adds a technology. ADRs are written before the code that depends on them and accepted by the owner (gate G2 for Sprint 2's set).

## Alternatives considered

| Option | Why not |
|---|---|
| Decisions only in chat or commit messages | Not findable, no alternatives recorded |
| One large architecture document | Hard to see when and why a single decision changed |
| A wiki outside the repository | Drifts from the code; not reviewed with it |

## Consequences

- Reviewers can trace any design choice to its reasoning.
- Changing a decision means writing a superseding ADR, which forces the trade-off to be stated again.

## Trade-offs

Writing ADRs costs time up front; the cost is kept low by a short template and by writing only for significant decisions.
