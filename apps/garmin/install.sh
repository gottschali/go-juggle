#!/usr/bin/env bash
# Copies the built app onto a Garmin watch connected by USB: install.sh <file.prg>
set -euo pipefail
. "$(dirname "$0")/watch.sh"

app="$1"
connect_watch
gio copy "$app" "$garmin/Apps/$(basename "$app")"
gio mount -u "$watch"
echo "Installed. Unplug the watch and open \"Go Juggle test\"."
