#!/usr/bin/env bash
# Stops the services started by start-stack.sh. Leaves PostgreSQL, Redis and Mailpit running.
cd "$(dirname "$0")"
if [ -f .run/pids ]; then xargs kill <.run/pids 2>/dev/null || true; fi
rm -rf .run
