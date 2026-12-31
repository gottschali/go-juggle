#!/usr/bin/env bash
# Copies the recordings of the wrist off a Garmin watch connected by USB, into
# recordings/: fetch-recordings.sh [first day, today if left out]
#
# The watch keeps them among all its other activities, named by date. Each new one
# since that day is read, and only ours are kept.
set -euo pipefail
. "$(dirname "$0")/watch.sh"

since="${1:-$(date +%F)}"
into="$(dirname "$0")/recordings"
mkdir -p "$into"
part="$(mktemp)"
trap 'rm -f "$part"' EXIT

connect_watch
found=0
while IFS= read -r name; do
  [[ "$name" == *.fit && ! "$name" < "$since" && ! -e "$into/$name" ]] || continue
  gio cat "$garmin/Activity/$name" > "$part"
  # The name of the lap field in recordWrist, Recorder.mc.
  if grep -qa juggling_trick "$part"; then
    cp "$part" "$into/$name"
    echo "$into/$name"
    found=$((found + 1))
  fi
done < <(gio list "$garmin/Activity")
gio mount -u "$watch"
echo "$found new recordings since $since."
