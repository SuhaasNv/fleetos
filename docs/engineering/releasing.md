# Releasing FleetOS

How a commit on `main` becomes a release candidate and then a release. The decision is [ADR-0023](../adr/0023-release-tags-and-environments.md). **Every tag needs the owner's yes**, as every push does.

## What happens on its own

Every merge to `main` that passes CI (`checks` and `e2e`) builds the four service images for amd64 and arm64 and pushes them to `ghcr.io/suhaasnv/fleetos/<service>` tagged `sha-<first 12 characters of the commit>`. There is no `latest`. The images report `version` (`0.0.0-sha.<12>`) and `commit` in `GET /health`, and the web apps show `FleetOS <version>` in the footer (`dev` when built locally).

## Cut a release candidate

1. Get the owner's yes for the version and the commit.
2. Actions tab, workflow `release`, Run workflow: `version` `0.4.0`, `kind` `candidate`, `rc` `1`, `ref` the commit SHA on `main` (empty means the latest `main`).
3. The workflow checks that the commit is on `main` and CI passed on it, refuses an existing tag, adds the name `0.4.0-rc.1` to the existing images (no rebuild), pushes the annotated tag `v0.4.0-rc.1` and creates a pre-release with generated notes.
4. A fix during the candidate is a new commit on `main` and `rc` `2`.

## Cut the final release

1. The owner accepts the candidate (staging smoke and end-to-end tests once staging exists, the sprint review before that).
2. Run `release` with `kind` `final`, the same `version` and **the same commit as the accepted candidate**. The workflow refuses if no `v0.4.0-rc.N` tag points at that commit.
3. The job uses the `production` environment, so GitHub waits for the owner's approval before it runs. It adds `0.4.0` to the same digests, pushes `v0.4.0` and creates the release.

## What each environment runs

| Environment | Runs | Status |
|---|---|---|
| Local | whatever is checked out, Docker Compose | now |
| dev | latest `main` (`sha-…`) | from Sprint 10 |
| staging | release candidates (`-rc.N`) only | from Sprint 10 |
| prod | final releases only | from Sprint 12 |

## Roll back

- Tags and images are never moved or deleted. A mistake gets a new number: a bad candidate becomes `rc.2`, a bad final becomes a patch (`0.4.1`).
- Until the cloud exists, roll back locally by running the previous version's images: `docker pull ghcr.io/suhaasnv/fleetos/gateway:0.3.0` and start Compose with that tag.
- In staging and production (from Sprint 10), revert the promotion commit in `deploy/envs/<env>`; Argo CD returns to the previous digests.
- A hotfix after a release: branch `hotfix/0.4.1` from `v0.4.0`, then `v0.4.1-rc.1` and `v0.4.1`, and merge the fix into `main` too.
