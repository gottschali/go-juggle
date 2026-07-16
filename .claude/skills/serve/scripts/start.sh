#!/usr/bin/env bash
# Build (if needed) and start the go-juggle server for the current checkout,
# then wait until it is healthy. Prints the base URL on success.
#
# Usage: start.sh [PORT] [--rebuild]
#   PORT       defaults to 8080 (use different ports for parallel worktrees)
#   --rebuild  force a fresh `make wasm` + frontend build before starting
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

port=8080
rebuild=false
for arg in "$@"; do
  case "$arg" in
    --rebuild) rebuild=true ;;
    *) port=$arg ;;
  esac
done

pidfile="/tmp/go-juggle-server-$port.pid"
logfile="/tmp/go-juggle-server-$port.log"

if [ -f "$pidfile" ] && kill -0 "$(cat "$pidfile")" 2>/dev/null; then
  echo "already running (pid $(cat "$pidfile")): http://127.0.0.1:$port"
  exit 0
fi

# A server we did not start may hold the port (e.g. an air dev session).
# Refuse instead of reporting the foreign server as ours.
if curl -sf -o /dev/null "http://127.0.0.1:$port/api/v1/health"; then
  echo "port $port is already served by a process this skill did not start; pass another port" >&2
  exit 1
fi

if $rebuild || [ ! -f frontend/public/wasm/siteswap.wasm ]; then
  make wasm
fi
if $rebuild || [ ! -f static/app/index.html ]; then
  (cd frontend && pnpm install --silent && pnpm run build)
fi

PORT=$port nohup go run ./cmd/server >"$logfile" 2>&1 &
echo $! > "$pidfile"

for _ in $(seq 1 60); do
  if ! kill -0 "$(cat "$pidfile")" 2>/dev/null; then
    rm -f "$pidfile"
    echo "server exited during startup; last log lines:" >&2
    tail -20 "$logfile" >&2
    exit 1
  fi
  if curl -sf -o /dev/null "http://127.0.0.1:$port/api/v1/health"; then
    echo "up: http://127.0.0.1:$port (pid $(cat "$pidfile"), log $logfile)"
    exit 0
  fi
  sleep 1
done

echo "server did not become healthy; last log lines:" >&2
tail -20 "$logfile" >&2
exit 1
