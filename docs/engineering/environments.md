# Environments: Dev, Staging and Production

| | |
|---|---|
| Status | v0.4, owner decision 2026-11-28: hosting on **DigitalOcean Kubernetes (DOKS)** in Singapore, replacing the earlier Railway plan |
| Last updated | 2026-11-29 |
| Timing | Owner decision 2026-11-29 ([ADJ-14](../project/roadmap.md#3-adjustments-to-the-briefs-roadmap)): the cluster and hosted `dev` are created in Sprint 10, after a working MVP; until then all environments run locally on Docker Compose. Sections below that say Sprint 3 now mean Sprint 10 |
| Related | [Delivery strategy](delivery-strategy.md) · [NFRs](../requirements/non-functional-requirements.md) · [Roadmap](../project/roadmap.md) · [Constraints](../requirements/constraints-and-assumptions.md) |

FleetOS runs in three shared environments, **dev**, **staging** and **production**, on one DigitalOcean Kubernetes cluster in the Singapore region (SGP1). Around them sit each developer's **local** Docker Compose setup and an **ephemeral** full stack in CI for every pull request.

## 1. Why three environments

| Environment | Question it answers | If it didn't exist |
|---|---|---|
| **dev** | "Does the latest `main` work when every service runs together in the cloud?" | Integration problems would first appear in staging |
| **staging** | "Is this exact release safe for production?" | Releases would be tested for the first time in production |
| **production** | "Is the system working for its users?" | |

The rule that ties them together: **build once, promote the same artifact.** CI builds each image once and pushes it to GitHub Container Registry; the image digest that passed in dev is the one promoted to staging and then production. Only configuration and secrets change between environments, never code.

## 2. Why DigitalOcean (owner decision, 2026-11-28)

The brief named Azure. The owner first chose Railway, then DigitalOcean after comparing cost and capability. DigitalOcean keeps everything the brief asked for (Kubernetes, Helm, Terraform, canary releases, chaos experiments) at a small-team price.

| Need | On DigitalOcean | Source |
|---|---|---|
| Managed Kubernetes | DOKS; standard control plane free, high-availability control plane $40 per month, cluster autoscaler free | [DOKS pricing](https://www.digitalocean.com/pricing/kubernetes) |
| Nodes | Basic droplets, for example 2 vCPU / 4 GB at about $24 per month | [Pricing overview](https://www.activepieces.com/blog/digitalocean-pricing-plans-and-real-costs-in-2026) |
| Managed PostgreSQL | From about $15 per month; a cluster can be forked to any point in the last 7 days (point-in-time recovery) | [Managed databases](https://www.digitalocean.com/pricing/managed-databases), [Forking](https://docs.digitalocean.com/products/databases/postgresql/how-to/fork-clusters/) |
| Load balancer | About $12 per month | [Pricing overview](https://www.activepieces.com/blog/digitalocean-pricing-plans-and-real-costs-in-2026) |
| Object storage for photos and Terraform state | Spaces, from about $5 per month | [Pricing](https://digitalocean.com/pricing) |
| Infrastructure as code | Official Terraform provider for DigitalOcean | Sprint 2 ADR |
| Scoped API tokens | Custom-scope personal access tokens | [Token scopes](https://docs.digitalocean.com/reference/api/scopes/) |

Prices are from public pages and summaries checked on 2026-11-28; the Sprint 2 ADR confirms them on DigitalOcean's own calculator.

## 3. Overview

```mermaid
flowchart LR
    subgraph Laptop
        L[local<br/>Docker Compose on OrbStack]
    end
    subgraph CI[GitHub Actions]
        E[ephemeral<br/>full stack per pull request]
        IMG[(GHCR images<br/>built once, signed)]
    end
    subgraph DO[DigitalOcean SGP1]
        subgraph K8s[DOKS cluster fleetos]
            D[namespace dev]
            S[namespace staging]
            P[namespace prod<br/>own node pool]
            O[namespace observability]
            A[Argo CD]
        end
        PG[(Managed PostgreSQL<br/>production)]
        SP[(Spaces<br/>photos, state)]
        LB[Load balancer]
    end
    L -->|push branch| E
    E -->|owner merges to main| IMG
    IMG --> A
    A -->|automatic| D
    A -->|promotion PR approved| S
    A -->|promotion PR approved| P
    P --> PG
    LB --> D
    LB --> S
    LB --> P
```

| | local | ephemeral (CI) | dev | staging | production |
|---|---|---|---|---|---|
| **Purpose** | Write and debug | Prove a pull request with tests | Integrate `main` continuously | Rehearse each release exactly as production | Serve users |
| **Runs on** | Docker Compose | Docker Compose in a CI runner | DOKS, namespace `dev` | DOKS, namespace `staging` | DOKS, namespace `prod` on its own node pool |
| **Deployed when** | Developer runs it | Every push to a pull request | Every merge to `main` | Each release tag | After staging sign-off |
| **Version** | Working copy | PR head | Latest `main` (`sha-` tag) | Release (`1.4.0`) | Same digest as staging |
| **Who approves** | | Automatic | The owner's merge to `main` (Q13) | Owner, per promotion | Owner, per promotion |
| **Data** | Seed data | Seed data, destroyed after run | Seed data, reset weekly | Reference data set (NFR-CAP-002), synthetic | Demo operators and invited users; no real payments |
| **Payment provider** | Simulator | Simulator | Simulator | Simulator, provider test mode once integrated | Provider test mode or simulator; never live (C-08) |
| **Email** | Mailpit | Mailpit | Mailpit in the namespace | Catch-all sandbox | Real provider, allow-listed recipients only |
| **Replicas per service** | 1 | 1 | 1 | 2 for gateway, booking, payment | 2 or more, autoscaled |
| **PostgreSQL** | One container, a database per service | Same | In-cluster PostgreSQL (operator-managed), a database per service | Same, own instance | **DigitalOcean Managed PostgreSQL**, a database per service |
| **Redis, Redpanda** | Containers | Containers | In the namespace | In the namespace | In the namespace (managed Valkey optional) |
| **Backups** | None | None | None | Daily | Managed point-in-time recovery, 7 days |
| **Alerts** | None | CI failure | None | To a channel | Pages the owner (SLO burn, outages) |
| **SLO** | None | None | None | Best effort | 99.9% for critical journeys (NFR-AVL-001) |
| **Access** | Developer | CI | Owner can read and debug | Changes only through Git | Changes only through Git; break-glass audited |
| **Uptime** | When in use | During a run | Always (small) | Scaled down when idle | Always on from Sprint 12 (Q15) |

## 4. Environment parity

**Identical across dev, staging and production:** image digests (when promoted), the Helm chart and its templates, versions of PostgreSQL, Redis and Redpanda, migrations and their order, network policies, authentication setup (different keys).

**Allowed to differ** (Helm values and secrets only): replicas and resources, autoscaling limits, domains and CORS allow-list, secrets and signing keys (never shared), data, log retention, alert routing, feature flags, payment and email provider modes, and production's managed database instead of an in-cluster one.

Local and CI run Docker Compose instead of Kubernetes. The images are the same, so the gap is orchestration only; dev and staging catch what it hides (probes, network policies, rolling behaviour).

## 5. Isolation and access

- **Namespaces** `dev`, `staging`, `prod` with default-deny network policies: a pod in `staging` cannot reach a pod in `prod`. DOKS uses Cilium as its network plugin; standard Kubernetes network policies are used, and any limit (for example on DNS-based egress rules) is recorded in the Sprint 2 ADR.
- **Production node pool** with a taint, so only production pods run there and a busy dev or staging workload cannot starve it. A separate production cluster is the upgrade path if budget allows.
- **Only the gateway and the three frontends** are reachable from outside, through one load balancer and the Gateway API; everything else is cluster-internal.
- **Secrets** are kept in Git encrypted with Sealed Secrets (or SOPS; Sprint 2 ADR) and decrypted only inside the cluster. Each environment has its own JWT signing keys, webhook secrets and database credentials.
- **Deployments** happen through Argo CD, which pulls from Git. CI never holds cluster credentials; it only builds images and opens promotion pull requests. Terraform runs with a DigitalOcean token scoped to the resources it manages, stored as a GitHub environment secret.
- **Humans** change staging and production only through Git; a manual `kubectl` change is a break-glass action recorded in the incident log (and Argo CD's self-heal reverts it).

## 6. Data and recovery

- **Production RPO (5 minutes):** DigitalOcean Managed PostgreSQL can be forked to a chosen point within the last 7 days. The Sprint 12 drill restores to a timestamp and measures the gap.
- **Production RTO (30 minutes):** measured in the same drill: fork the cluster, point the services at it, run smoke tests.
- **Events after a restore:** each service's outbox lives in its own database, so a restore and the event stream are reconciled by the reconciliation jobs; the DR runbook explains the steps.
- **Dev and staging databases** run in the cluster with an operator (CloudNativePG or similar, Sprint 2 ADR) and daily backups to Spaces for staging.
- **No production data in lower environments**: staging uses generated reference data.

## 7. Naming

| Thing | dev | staging | production |
|---|---|---|---|
| Customer web | `dev.<domain>` | `staging.<domain>` | `<domain>` |
| Fleet dashboard | `fleet.dev.<domain>` | `fleet.staging.<domain>` | `fleet.<domain>` |
| Admin dashboard | `admin.dev.<domain>` | `admin.staging.<domain>` | `admin.<domain>` |
| API gateway | `api.dev.<domain>` | `api.staging.<domain>` | `api.<domain>` |
| Namespace | `dev` | `staging` | `prod` |
| Helm values | `values-dev.yaml` | `values-staging.yaml` | `values-prod.yaml` |
| GitHub environment | `dev` | `staging` | `production` |

TLS certificates come from Let's Encrypt through cert-manager. Non-production sites show a coloured environment banner and send `X-Robots-Tag: noindex`.

## 8. Promotion flow (GitOps)

```mermaid
sequenceDiagram
    autonumber
    actor Owner
    participant GH as GitHub
    participant CI as GitHub Actions
    participant Reg as GHCR
    participant Env as deploy/envs
    participant Argo as Argo CD
    Owner->>GH: merge pull request to main
    GH->>CI: build, test, scan, sign
    CI->>Reg: push image (digest D)
    CI->>Env: commit dev = digest D
    Argo->>Argo: sync dev
    CI->>CI: smoke tests on dev
    Owner->>GH: merge release pull request (tag 1.4.0)
    CI->>Env: open PR "staging: booking-service 1.4.0 (D)"
    Owner->>GH: review and merge
    Argo->>Argo: sync staging
    CI->>CI: E2E, load and failure tests on staging
    CI->>Env: open PR "prod: booking-service 1.4.0 (D)"
    Owner->>GH: review and merge
    Argo->>Argo: sync prod
```

- The desired state of each environment lives in Git (`deploy/envs/<env>/`), listing the image digest of every service. Promoting is a pull request that changes a digest; repository rules require the owner's review before a merge to `staging` or `prod` folders. Every deployment is reviewed, recorded and reversible with `git revert`.
- **Gates**: dev smoke tests before a release can go to staging; staging E2E tests and the relevant failure scenarios before production.
- **Database migrations** run as a Kubernetes Job (Argo CD pre-sync hook) before new pods start, in every environment, following expand and contract ([delivery strategy, 3.4](delivery-strategy.md#34-database-migrations-expand-and-contract)).
- **Configuration**: services read only environment variables, validated at start-up; a service with missing or invalid configuration refuses to start.
- **Infrastructure** (cluster, node pools, database, Spaces, load balancer, DNS, firewalls) is Terraform with the official DigitalOcean provider: `plan` on the pull request, `apply` after merge with the owner's approval. State is kept in a Spaces bucket.

## 9. Observability and SRE in the cluster

| Piece | Where | Note |
|---|---|---|
| Metrics, alerts | Prometheus and Alertmanager (kube-prometheus-stack) in `observability` | Scrapes every namespace; alerts route by environment |
| Dashboards | Grafana in `observability` | Application, infrastructure and business dashboards from the brief |
| Logs | Loki | Retention 3 days dev, 7 staging, 30 production |
| Traces | Tempo, fed by the OpenTelemetry Collector | One trace per booking saga |
| Errors | Sentry (free developer plan) | Frontends and services |
| Chaos experiments | Chaos Mesh, **staging only** | Pod kills, network delay and partitions for failure scenarios F-01 to F-11 |

The stack needs roughly 2.5 to 3 GB of memory. If the nodes are tight, metrics, logs and traces can be sent to Grafana Cloud's free tier instead (10,000 active series, 50 GB of logs and 50 GB of traces a month, 14-day retention; [source](https://grafana.com/products/cloud/free-tier)).

## 10. Production for a portfolio project

There are no real customers, so production means **production-grade operation**: real domain and TLS, its own node pool and managed database with point-in-time recovery, SLOs and alerting, changes only through Git with approval, and a restore drill.

Safeguards because it is public:
- Customer registration is invite-only or allow-listed (a feature flag), so real people do not store personal data in a demo.
- Payments use the simulator or a provider's test mode; no live keys exist anywhere (C-08).
- A notice on every page says it is a demonstration.

Production stays **always on from Sprint 12** (owner decision).

## 11. When each environment appears

| Sprint | What exists |
|---|---|
| 2 | Terraform skeleton for the DigitalOcean project; GitHub environments `dev`, `staging`, `production`; configuration schema per service; Helm chart skeleton |
| 3 | **DOKS cluster** with 2 nodes, Argo CD, the `dev` namespace with the first services (gateway, identity, notification, PostgreSQL); every pull request also runs the full stack in CI |
| 4 to 9 | Each new service joins dev as it is built |
| 10 | **staging** namespace; release pipeline with signing, promotion pull requests and rollback; rolling and blue-green deployments proven in staging |
| 11 | Observability stack; load tests and Chaos Mesh experiments against staging (never production) |
| 12 | **prod** namespace on its own node pool, Managed PostgreSQL with point-in-time recovery; first promotion; restore drill timed |

Owner decision Q14 put hosted dev in Sprint 3. On DigitalOcean that brings Kubernetes forward from the brief's "after the core works" to Sprint 3, kept to a minimal Helm chart until Sprint 10.

## 12. Cost estimate

| Period | What runs | About per month |
|---|---|---|
| Sprints 3 to 9 | Cluster with 2 nodes (2 vCPU / 4 GB), load balancer, Spaces | $65 |
| Sprints 10 to 11 | Add a third node for staging and observability | $90 |
| Sprint 12 onward | 3 shared nodes, 1 production node, load balancer, Managed PostgreSQL, Spaces and volumes | $125 to $135 |
| Optional | High-availability control plane | +$40 |

Estimates from public prices on 2026-11-28; usage alerts and a monthly budget are set on the account, and actual cost is recorded each sprint from Sprint 3. Scaling `staging` to zero when idle and keeping dev small keeps the bill near the low end.

## 13. Decisions

| # | Decision | Status |
|---|---|---|
| Q7 | DigitalOcean (DOKS, SGP1) for hosting, Terraform for infrastructure, Argo CD for deployment; replaces Railway | Owner decided 2026-11-28 |
| Q13 | Merging to `main` also deploys to dev; staging and production need a separate approval | Owner decided |
| Q14 | Hosted dev from Sprint 3 | Owner decided |
| Q15 | Production always on from Sprint 12 | Owner decided |
| ENV-4 | One cluster, three namespaces, production on its own node pool; separate production cluster as upgrade path | Sprint 2 ADR |
| ENV-5 | Ingress through the Gateway API (implementation chosen in the Sprint 2 ADR) with cert-manager | Sprint 2 ADR |
