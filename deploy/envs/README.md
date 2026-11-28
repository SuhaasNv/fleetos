# deploy/envs: desired state of each environment

Layout: `deploy/envs/<env>/<service>.yaml` for `dev`, `staging`, `prod`. Each file is a values file for the chart in `infrastructure/helm/fleetos-service`; `deploy/argocd/applicationset.yaml` makes Argo CD sync every file into the namespace of the same name (ADR-0015, environments.md section 8). Only the first service, `identity-service` (port 4001), exists so far.

## Promotion is a pull request

The same image digest moves dev, then staging, then prod; only values differ.

1. Merge to `main` builds the image; CI commits the new `image.digest` to `dev/` (the owner's merge is the approval, Q13).
2. For staging and prod, CI opens a pull request that changes `image.digest` in `staging/` or `prod/`. Repository rules require the owner's review before merge.
3. Argo CD syncs after merge. Rollback is `git revert` of the promotion commit.

## Placeholders to replace

- `ghcr.io/OWNER/...` in each values file and `OWNER` in the ApplicationSet `repoURL`.
- The all-zero `image.digest`, which is set by CI after the first image build (Sprint 3).

## Notes

- `prod` selects and tolerates the tainted `prod` node pool, which Terraform only creates in Sprint 12; apply the prod Application then.
- Secrets will be `SealedSecret` files committed next to the values (`deploy/envs/<env>/sealed-<service>.yaml`) and referenced through `envFromSecrets` (ADR-0016). None exist yet.
- Namespaces, network policies and Argo CD itself are installed in Sprint 3.
