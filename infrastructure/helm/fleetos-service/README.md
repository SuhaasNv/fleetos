# fleetos-service chart

One generic chart for every NestJS service (ADR-0015). A service is one values file per environment under `deploy/envs/<env>/`.

Renders: Deployment (non-root uid 10001, read-only root filesystem with a `/tmp` emptyDir, all capabilities dropped, rolling update with `maxUnavailable: 0`, readiness and liveness on `/health`), Service, ServiceAccount (token not mounted), and optionally an HTTPRoute (`httpRoute.enabled`, off by default) and a PodDisruptionBudget (`pdb.enabled`, off by default so a single replica never blocks a node drain).

## Image

Set `image.repository` and either `image.digest` (preferred, `sha256:...`) or `image.tag`. The chart fails if neither is set or the tag is `latest`.

## Main values

| Value | Default | Meaning |
|---|---|---|
| `port` | `4001` | Container port; also passed to the app as `PORT` |
| `env` | `{}` | Plain environment variables |
| `envFromSecrets` | `[]` | Secrets loaded with `envFrom` |
| `probes.path` | `/health` | Liveness and readiness path |
| `replicaCount`, `resources` | 1, small | Per environment |
| `httpRoute.*` | off | Gateway API route (ADR-0017); needs `parentRefs` and `hostnames` |

## Not included yet

NetworkPolicy, HorizontalPodAutoscaler, the migration Job (Argo CD pre-sync hook), Argo Rollouts and ServiceMonitor arrive with the sprints that need them (3, 10 and 11).

## Check

```sh
helm lint infrastructure/helm/fleetos-service -f deploy/envs/dev/identity-service.yaml
helm template identity-service infrastructure/helm/fleetos-service -f deploy/envs/dev/identity-service.yaml
```
