# 0003. NestJS and TypeScript for every service

| | |
|---|---|
| Status | Accepted (gate G2, 2026-11-28) |
| Date | 2026-11-28 |
| Requirements | C-04, NFR-MNT-001, NFR-MNT-002, FR-API-005 |

## Context

The brief names NestJS for the gateway and services, TypeScript in strict mode, REST with OpenAPI, Jest and Supertest. The frontends are TypeScript too.

## Problem

Which framework and language give six services a consistent structure, strong typing, good testing and OpenAPI output, without one person having to master several stacks?

## Decision

Every service and the gateway use **NestJS on Node.js LTS with TypeScript in strict mode**. Each service is layered as the brief asks:

| Layer | Holds | May import |
|---|---|---|
| `domain` | Entities, value objects, domain rules (state machines, pricing), no framework code | Nothing outside `domain` |
| `application` | Use cases (commands, queries), ports (interfaces) for repositories and external systems | `domain` |
| `infrastructure` | Database repositories, broker producer and consumer, HTTP clients, provider adapters | `application`, `domain` |
| `api` | Controllers, request and response DTOs, validation, OpenAPI decorators | `application` |

Validation uses one library consistently (class-validator with NestJS's validation pipe, or Zod; decided with the ORM ADR). OpenAPI is generated from the code and checked in CI against the committed contract.

## Alternatives considered

| Option | Why not |
|---|---|
| Express or Fastify without a framework | Each service would invent its own structure for modules, dependency injection and validation |
| Go or Kotlin for the critical services | Faster or more strongly typed in places, but two stacks for one person, and the brief sets TypeScript |
| Different stacks per service | Shows polyglot skills but multiplies tooling, CI and learning cost |

## Consequences

- One mental model across services; shared tooling packages for lint, tsconfig and testing (not shared business logic, NFR-MNT-004).
- Domain code stays testable without NestJS, which keeps pricing and state machines fast to unit test (NFR-MNT-003).
- Node's single-threaded model means CPU-heavy work (Argon2id hashing) needs a bounded worker pool (NFR-SEC-001).

## Trade-offs

NestJS adds decorators and module boilerplate; the layering rule keeps it at the edges so the domain stays plain TypeScript.
