#!/usr/bin/env bash
# Tries the watch against this checkout. Puts the app on the connected watch, and runs
# the site with example data at an https address that only your own Tailscale devices can
# open. Ctrl-C ends both, and the example data is gone.
set -euo pipefail
cd "$(dirname "$0")"
port="${PORT:-8145}"

name="$(tailscale status --json | python3 -c 'import json, sys; print((json.load(sys.stdin).get("CertDomains") or [""])[0])')"
if [ -z "$name" ]; then
  echo "Tailscale is off, or has no https yet: https://tailscale.com/kb/1153/enabling-https" >&2
  exit 1
fi
if [ "$(tailscale serve status --json)" != "{}" ]; then
  echo "Tailscale already serves something else here, see: tailscale serve status" >&2
  exit 1
fi

# Changing this needs root, unless you are Tailscale's operator.
serve() { tailscale serve "$@" 2>/dev/null || sudo tailscale serve "$@"; }

make install LOG="https://$name" ||
  echo "Not installed. This goes on with the app that is on the watch."

# Building takes a minute, so the address is told once it answers.
tell() {
  until curl -sf -m 20 -o /dev/null "https://$name/.well-known/juggling.json"; do sleep 1; done
  echo
  echo "Ready: https://$name (dev@example.com / devpassword123)"
  echo
}

trap 'kill "$waiting" 2>/dev/null || true; serve --https=443 off' EXIT
serve --bg "$port" >/dev/null
echo "Building the site, this takes a minute."
tell &
waiting=$!
PUBLIC_URL="https://$name" ../../scripts/with-postgres make -C ../.. serve PORT="$port"
