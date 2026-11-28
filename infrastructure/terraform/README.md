# Terraform: FleetOS on DigitalOcean

Skeleton for the single DOKS cluster described in ADR-0014 and `docs/engineering/environments.md`. **Nothing is applied yet: apply only after gate G3 (owner approval), before Sprint 3.**

## What it creates

| Resource | Notes |
|---|---|
| VPC | Private network in `sgp1` |
| DOKS cluster `fleetos` | Free control plane (no HA), surge upgrades, latest patch of `kubernetes_version_prefix` |
| Node pool `shared` | 2 vCPU / 4 GB, autoscaler 2 to 4 nodes (2 from Sprint 3, 3 from Sprint 10) |
| Node pool `prod` (off by default) | Tainted `pool=prod:NoSchedule`; enable with `enable_prod_pool = true` in Sprint 12 |

The namespaces (`dev`, `staging`, `prod`, `observability`, `argocd`) and network policies are Kubernetes resources installed by Argo CD in Sprint 3, not by Terraform.

## Monthly cost (from environments.md, section 12)

About $65 for Sprints 3 to 9 (2 nodes, load balancer, Spaces), $90 for Sprints 10 and 11, $125 to $135 from Sprint 12. The HA control plane is +$40 and stays off. Re-check on DigitalOcean's calculator before apply.

## Deferred (documented, not yet written)

- Managed PostgreSQL for prod: Sprint 12, not included now.
- Load balancer: created by Envoy Gateway (ADR-0017) in Sprint 3, not by Terraform.
- Spaces buckets for photos and database backups, firewall, DNS records and a DigitalOcean project: added with the sprint that needs them.
- The state bucket itself: created by hand once, since Terraform cannot keep its state in a bucket it has not made yet.

## Init and plan

State is kept in a Spaces bucket. The backend block only holds fixed flags; pass the rest at init (never commit them):

```sh
export DIGITALOCEAN_TOKEN=...            # scoped token, from the password manager
export AWS_ACCESS_KEY_ID=...             # Spaces access key
export AWS_SECRET_ACCESS_KEY=...         # Spaces secret key

terraform init \
  -backend-config="bucket=<state-bucket>" \
  -backend-config="key=fleetos/terraform.tfstate" \
  -backend-config="region=us-east-1" \
  -backend-config="endpoints={s3=\"https://sgp1.digitaloceanspaces.com\"}"

cp terraform.tfvars.example terraform.tfvars
terraform plan
```

(`region=us-east-1` is a placeholder the S3 backend requires; Spaces ignores it.)

Offline checks, as run by CI: `terraform fmt -check -recursive`, `terraform init -backend=false`, `terraform validate`.

## Rules

- `apply` only after gate G3 and with the owner's approval, per environments.md section 8.
- Never commit `terraform.tfvars`, state files or tokens (all gitignored).
