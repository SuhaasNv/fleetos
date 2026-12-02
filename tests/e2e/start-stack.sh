#!/usr/bin/env bash
# Starts what the end-to-end test needs: runs the database migrations, then the four built
# services as Node processes. Prerequisites: PostgreSQL, Redis and Mailpit are up
# (docker compose --profile core up -d --wait) and `pnpm build` has run.
# Stop with tests/e2e/stop-stack.sh. Logs and PIDs go to tests/e2e/.run/.
# E2E_PORT_BASE moves the whole set (gateway = base, identity +1, fleet +2, notification +5).
set -euo pipefail
cd "$(dirname "$0")/../.."

BASE=${E2E_PORT_BASE:-4000}
GATEWAY=$BASE IDENTITY=$((BASE + 1)) FLEET=$((BASE + 2)) NOTIFICATION=$((BASE + 5))
ROOT=$PWD
RUN=tests/e2e/.run
DB=${E2E_DB_HOST:-127.0.0.1:5432}

if [ -s "$RUN/pids" ]; then echo "Stack already started (see $RUN/pids); run stop-stack.sh first." >&2; exit 1; fi
mkdir -p "$RUN/photos"

echo "Migrating databases"
DATABASE_URL="postgresql://identity:local-only-identity@$DB/identity_db" pnpm --filter @fleetos/identity-service migrate >/dev/null
DATABASE_URL="postgresql://notification:local-only-notification@$DB/notification_db" pnpm --filter @fleetos/notification-service db:migrate >/dev/null
DATABASE_URL="postgresql://fleet:local-only-fleet@$DB/fleet_db" pnpm --filter @fleetos/fleet-service migrate >/dev/null

# Throwaway keys for this run (never committed). Fresh Redis prefix so rate limits start at zero.
JWT_PRIVATE_KEY=$(openssl ecparam -name prime256v1 -genkey -noout | openssl pkcs8 -topk8 -nocrypt | awk 'NF { printf "%s\\n", $0 }')
MFA_ENCRYPTION_KEY=$(openssl rand -base64 32)
PREFIX="e2e$(date +%s):"
export NODE_ENV=production REDIS_URL=redis://127.0.0.1:6379 REDIS_KEY_PREFIX="$PREFIX"

start() { # name dir port, then VAR=value pairs
  local name=$1 dir=$2 port=$3
  shift 3
  # exec: the PID recorded is the node process itself, and no shell keeps the caller's pipes open.
  (cd "$dir" && exec env PORT="$port" "$@" node dist/main.js >"$ROOT/$RUN/$name.log" 2>&1 </dev/null) &
  echo $! >>"$ROOT/$RUN/pids"
}

start identity services/identity-service "$IDENTITY" \
  DATABASE_URL="postgresql://identity:local-only-identity@$DB/identity_db" \
  NOTIFICATION_URL="http://127.0.0.1:$NOTIFICATION" \
  JWT_PRIVATE_KEY="$JWT_PRIVATE_KEY" MFA_ENCRYPTION_KEY="$MFA_ENCRYPTION_KEY"
start notification services/notification-service "$NOTIFICATION" \
  DATABASE_URL="postgresql://notification:local-only-notification@$DB/notification_db" \
  IDENTITY_URL="http://127.0.0.1:$IDENTITY" SMTP_HOST=127.0.0.1 SMTP_PORT=1025 \
  MAIL_FROM="FleetOS <no-reply@fleetos.local>"
start fleet services/fleet-service "$FLEET" \
  DATABASE_URL="postgresql://fleet:local-only-fleet@$DB/fleet_db" \
  IDENTITY_JWKS_URL="http://127.0.0.1:$IDENTITY/.well-known/jwks.json" \
  PHOTO_DIR="$ROOT/$RUN/photos"
start gateway services/gateway "$GATEWAY" \
  IDENTITY_URL="http://127.0.0.1:$IDENTITY" FLEET_URL="http://127.0.0.1:$FLEET"

for port in $GATEWAY $IDENTITY $FLEET $NOTIFICATION; do
  for _ in $(seq 60); do
    curl -fs "http://127.0.0.1:$port/health" >/dev/null && continue 2
    sleep 1
  done
  echo "Service on port $port did not become healthy; see $RUN/*.log" >&2
  exit 1
done
echo "Stack ready: gateway http://localhost:$GATEWAY"
