# Finds a Garmin watch connected by USB, for the other scripts here. It shows up like
# a phone (MTP), so this goes through gio.

# Sets $garmin to the watch's GARMIN folder. Release it with `gio mount -u "$watch"`.
connect_watch() {
  # The watch takes a while to show up after it is plugged in.
  for _ in {1..20}; do
    # 091e is Garmin's USB vendor id, so a connected phone is never picked.
    watch="$(gio mount -li | sed -n 's/^ *activation_root=\(mtp:\/\/091e_.*\)$/\1/p' | head -n 1)"
    [ -n "$watch" ] && break
    sleep 1
  done
  if [ -z "$watch" ]; then
    echo "No Garmin watch found. Is it plugged in and unlocked?" >&2
    exit 1
  fi
  gio mount "$watch" 2>/dev/null || true # it may be mounted already
  garmin="${watch}Internal Storage/GARMIN"
}
