# 0017. Kubernetes Gateway API with Envoy Gateway and cert-manager

| | |
|---|---|
| Status | Accepted (gate G2, 2026-11-28) |
| Date | 2026-11-28 |
| Requirements | NFR-SEC-007, NFR-SEC-013, FR-ADM-016, delivery strategy section 6 |

## Context

Traffic from the internet must reach the API gateway and the three frontends over TLS, with separate hostnames per app and environment. The long-standing default, the community **ingress-nginx** controller, was retired: its retirement was announced in November 2025, best-effort maintenance ended in March 2026, and the Kubernetes project recommends moving to the Gateway API ([Kubernetes blog](https://kubernetes.io/blog/2025/11/11/ingress-nginx-retirement/), [statement, January 2026](https://www.kubernetes.io/blog/2026/01/29/ingress-nginx-statement/)).

## Problem

Which traffic entry layer is maintained, standard, and able to support blue-green and canary traffic shifting later?

## Decision

- **Gateway API** resources (`Gateway`, `HTTPRoute`) instead of `Ingress`.
- **Envoy Gateway** as the implementation, behind one DigitalOcean load balancer.
- **cert-manager** with Let's Encrypt for certificates, one per hostname family.
- Security headers, request size limits and CORS are applied at the API gateway service (NestJS), which owns those rules; Envoy handles TLS, routing and connection limits.
- Weighted `HTTPRoute` backends give Argo Rollouts a traffic router for exact canary percentages later.

## Alternatives considered

| Option | Why not |
|---|---|
| Keep ingress-nginx | Retired; no security fixes ([statement](https://www.kubernetes.io/blog/2026/01/29/ingress-nginx-statement/)) |
| Traefik | Maintained and simple, supports Gateway API; Envoy Gateway chosen for being the reference-style implementation of the standard |
| Cilium's Gateway API support | Possible since DOKS uses Cilium, but the managed Cilium configuration on DOKS limits what can be changed |
| One load balancer per service | About $12 a month each; pointless cost |

## Consequences

- One public entry point; every other service is cluster-internal.
- The same Gateway API knowledge applies on any Kubernetes provider.

## Trade-offs

Envoy Gateway is one more controller to run and upgrade; Gateway API is newer than Ingress, so some examples online still use Ingress.
