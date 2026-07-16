#!/usr/bin/env bash
# Stop a go-juggle server started by start.sh.
#
# Usage: stop.sh [PORT]   (default 8080)
set -euo pipefail

port=${1:-8080}
pidfile="/tmp/go-juggle-server-$port.pid"

if [ ! -f "$pidfile" ]; then
  echo "no pidfile for port $port; nothing to stop"
  exit 0
fi

pid=$(cat "$pidfile")
# `go run` spawns the compiled binary as a child; kill the whole group.
pkill -P "$pid" 2>/dev/null || true
kill "$pid" 2>/dev/null || true
rm -f "$pidfile"
echo "stopped server on port $port"
