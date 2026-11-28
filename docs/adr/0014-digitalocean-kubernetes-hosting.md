# 0014. DigitalOcean Kubernetes for dev, staging and production

| | |
|---|---|
| Status | Accepted (gate G2, 2026-11-28) |
| Date | 2026-11-28 |
| Requirements | Q7, Q13 to Q15, C-04, C-09, NFR-AVL-001, NFR-DR-001, NFR-DR-002, ADJ-7, ADJ-12 |

## Context

The brief asked for Kubernetes, Helm and Terraform on Azure, introduced after the core works. The owner compared Railway and DigitalOcean on cost and capability and chose DigitalOcean (environments v0.4), with a hosted dev environment from Sprint 3 and production always on from Sprint 12.

## Problem

Where and how do dev, staging and production run, so that the system is production-grade, isolated and affordable for one person?

## Decision

- **One DOKS cluster** in Singapore (SGP1): standard (free) control plane; the high-availability control plane (+$40 a month) is decided in Sprint 12 against the cost of downtime.
- **Namespaces** `dev`, `staging`, `prod`, `observability`, `argocd`, each with default-deny network policies.
- **Node pools**: a shared pool (2 nodes from Sprint 3, 3 from Sprint 10) and a tainted `prod` pool (from Sprint 12), 2 vCPU / 4 GB basic nodes, cluster autoscaler on with a ceiling.
- **Data**: in-cluster PostgreSQL managed by the CloudNativePG operator for dev and staging (with backups to Spaces for staging); **DigitalOcean Managed PostgreSQL** for production (point-in-time recovery over 7 days). Redis and Redpanda run in each namespace.
- **Infrastructure as code**: Terraform with the official DigitalOcean provider (cluster, pools, managed database, Spaces, load balancer, firewall, DNS); state in a Spaces bucket.
- **Images**: GitHub Container Registry (public repository, so free), multi-arch.

## Alternatives considered

| Option | Why not |
|---|---|
| Azure AKS (the brief's suggestion) | Strong platform, but higher baseline cost and more account overhead for a solo portfolio project |
| Railway | Least operations work and built-in PR environments, but no Kubernetes, Helm, Terraform, canary or chaos tooling in the cloud; chosen first and replaced |
| Separate production cluster | Best isolation; doubles fixed cost. Kept as the upgrade path |
| Managed PostgreSQL for every environment | Simplest operations; three managed clusters cost three times as much. In-cluster databases are acceptable for dev and staging |

## Consequences

- Real Kubernetes from Sprint 3 (minimal Helm chart until Sprint 10), which brings operational learning forward (risk R-25).
- Cost about $65 a month to Sprint 9, $90 in Sprints 10 and 11, $125 to $135 from Sprint 12 (environments, section 12).
- Production depends on one cluster and one managed database; the restore drill (NFR-DR-003) measures recovery.

## Trade-offs

More operations (upgrades, certificates, secrets, operators) than a platform like Railway, in exchange for the full Kubernetes, Terraform and SRE story the project exists to demonstrate.
