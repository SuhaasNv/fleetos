# Local stack (Docker Compose)

Spec: [ADR-0013](../../docs/adr/0013-docker-compose-locally.md). The compose file is `docker-compose.yml` at the repo root (project name `fleetos`).

## Start, stop, reset

```bash
cp .env.example .env                      # once; values are local-only placeholders
docker compose --profile core up -d --wait
docker compose --profile core --profile messaging up -d --wait   # add profiles as needed
docker compose --profile full down        # stop, keep data (named volumes)
docker compose --profile full down -v     # stop and delete all data
```

If the `docker compose` plugin is missing, use the standalone `docker-compose` (OrbStack ships it). Always pass the profiles on `down` too, or services in other profiles keep running.

## Profiles

| Profile | Services | Memory limits (sum) |
|---|---|---|
| `core` | postgres, redis, mailpit | 832 MB |
| `messaging` | redpanda, redpanda-console | 1024 MB |
| `observability` | otel-collector, prometheus, loki, tempo, grafana | 1920 MB |
| `full` | all of the above; application services and frontends join from Sprint 3 | |

## Ports (all bound to 127.0.0.1)

| Port | Service |
|---|---|
| 5432 | PostgreSQL |
| 6379 | Redis |
| 1025 / 8025 | Mailpit SMTP / web UI |
| 19092 | Redpanda Kafka API (from the host; containers use `redpanda:9092`) |
| 8080 | Redpanda Console |
| 3000 | Grafana (user `admin`, password `GRAFANA_ADMIN_PASSWORD` in `.env`; anonymous access off) |
| 9090 | Prometheus |
| 3100 | Loki |
| 3200 | Tempo |
| 4317 / 4318 | OTLP gRPC / HTTP into the OpenTelemetry Collector |

## Databases

One PostgreSQL container, six databases, each with its own user (`identity`, `fleet`, `booking`, `payment`, `notification`, `assistant`). Passwords come from `.env`. Each user owns only its own database and cannot connect to the others (`REVOKE ALL ... FROM PUBLIC`).

| Database | User |
|---|---|
| identity_db | identity |
| fleet_db | fleet |
| booking_db | booking |
| payment_db | payment |
| notification_db | notification |
| assistant_db | assistant |

The init script (`postgres/init-databases.sh`) runs only on an empty data volume. After changing it, run `down -v`.

## Telemetry wiring

Services send OTLP to the collector. Traces go to Tempo, logs to Loki, metrics are exposed on the collector (`:8889`) and scraped by Prometheus. Grafana has the three data sources provisioned.

## Measured memory

Measured on 2026-11-28 with `docker stats --no-stream`, OrbStack on an Apple Silicon Mac (aarch64), freshly started and idle, all three profiles running together. Idle numbers; they grow with data and traffic.

| Profile | Measured | Limit budget |
|---|---|---|
| `core` | 45 MiB (postgres 18, redis 6, mailpit 21) | under 1 GB |
| `messaging` | 166 MiB (redpanda 120, console 46) | about 1 GB |
| `observability` | 197 MiB (grafana 90, loki 32, otel-collector 29, tempo 24, prometheus 22) | about 2 GB |
| All three | 409 MiB | |

Redpanda is started with `--memory=512M`; raise it together with the container limit if you load-test.

## Image versions

postgres 17.6-alpine, redis 7.4.5-alpine, mailpit v1.27.8, redpanda v25.1.9, redpanda console v3.1.2, otel collector contrib 0.130.0, prometheus v3.5.0, loki 3.5.3, tempo 2.8.2, grafana 12.1.0. All publish `linux/arm64`.
