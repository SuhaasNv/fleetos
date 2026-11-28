# 0013. Docker Compose with profiles for local development

| | |
|---|---|
| Status | Accepted (gate G2, 2026-11-28) |
| Date | 2026-11-28 |
| Requirements | Brief section 5, C-03, C-07, NFR-PORT-001, NFR-PORT-002 |

## Context

Development happens on a MacBook Air M3 with 16 GB of RAM and OrbStack. The brief asks for Docker Compose, ARM64 images, one PostgreSQL container with a database per service, and profiles so not everything runs at once.

## Problem

How does one laptop run enough of FleetOS to develop any feature, without running all of it?

## Decision

One `docker-compose.yml` with profiles:

| Profile | Starts | Memory budget |
|---|---|---|
| `core` | PostgreSQL (one container, six databases and users created by an init script), Redis, Mailpit | under 1 GB |
| `messaging` | Redpanda (single node, dev mode) and Redpanda Console | about 1 GB |
| `observability` | OpenTelemetry Collector, Prometheus, Grafana, Loki, Tempo | about 2 GB |
| `full` | All of the above plus every service and frontend in containers | under 8 GB |

Day to day, infrastructure runs in containers and the one or two services being worked on run with hot reload on the host (`pnpm dev --filter booking-service`). Images are multi-arch (`linux/arm64`, `linux/amd64`). Volumes are named so `docker compose down` keeps data and `down -v` resets it. Measured memory per profile is recorded in Sprint 2 (B3).

## Alternatives considered

| Option | Why not |
|---|---|
| Local Kubernetes (kind, k3d, OrbStack Kubernetes) from day one | The brief says not to start with Kubernetes locally; more memory, slower feedback |
| Cloud development environments | Cost and latency; the laptop is capable |
| Each service with its own Compose file | Harder to start a coherent stack; one file with profiles is simpler |

## Consequences

- The same images run locally, in CI (ephemeral stack per pull request) and in the cluster, so environment gaps are about orchestration, not code.
- Kubernetes-specific behaviour (probes, network policies) is first exercised in the dev namespace on DigitalOcean from Sprint 3.

## Trade-offs

Compose cannot reproduce Kubernetes networking or rolling updates; dev and staging environments exist to catch those differences.
