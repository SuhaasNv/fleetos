# 0022. Vehicle photos: local files now, DigitalOcean Spaces with the cluster

| | |
|---|---|
| Status | Proposed (Sprint 4 plan, 2026-11-30) |
| Date | 2026-11-30 |
| Requirements | FR-FLT-006, RULE-31, NFR-PRIV, [ADR-0014](0014-digitalocean-kubernetes-hosting.md), roadmap ADJ-14 |

## Context

Operators upload up to 10 photos per vehicle (JPEG, PNG or WebP, at most 5 MB each). FleetOS must resize them for listings and remove location and camera metadata (FR-FLT-006). In the cloud, photos belong in DigitalOcean Spaces (ADR-0014), but there is no cloud until Sprint 10 (ADJ-14): everything runs locally on Docker Compose.

## Problem

Where do photos live before the cluster exists, and how do we avoid rewriting the upload code when Spaces arrives?

## Decision

- **Processing**: the Fleet service decodes every upload with `sharp`, rejects anything whose content is not really JPEG, PNG or WebP (checked from the decoded image, not the file name or `Content-Type`), auto-rotates it, writes two WebP renditions (1600 px and 400 px wide, never upscaled) and drops all metadata (EXIF, GPS, ICC beyond sRGB). The original is not kept.
- **Storage behind one small interface** with `put(key, bytes)`, `delete(key)` and `publicUrl(key)`:
  - **Now**: a local directory (`PHOTO_DIR`, default `services/fleet-service/.data/photos`, git-ignored). Fleet serves the files at `GET /v1/catalog/photos/{key}` with long-lived cache headers.
  - **Sprint 10**: a Spaces implementation using the S3 API; `publicUrl` returns the Spaces CDN address. Nothing else changes.
- Storage keys are random (`<vehicleId>/<uuid>-1600.webp`), never derived from file names.

## Alternatives considered

| Option | Why not now |
|---|---|
| An S3-compatible emulator in Docker Compose | One more container to run and update, with nothing gained before Spaces exists in Sprint 10 |
| Store image bytes in PostgreSQL | Bloats backups and the database; images are served far more often than they change |
| Keep the original upload | Keeps the metadata FR-FLT-006 asks us to remove, and doubles storage |

## Consequences

- `sharp` becomes a Fleet dependency (native binaries for macOS and Linux; the container image must use a matching base).
- The gateway accepts larger bodies on the photo upload route only (6 MB) while keeping 1 MB everywhere else.
- Local photos disappear if `.data` is deleted; that is acceptable for development data.

## Trade-offs

Two storage implementations instead of one, in exchange for no extra infrastructure before Sprint 10 and no change to upload code when Spaces arrives.
