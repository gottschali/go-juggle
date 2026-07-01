#!/usr/bin/env sh
# ffmpeg recipes for turning the animator's PNG frame sequence into overlay-ready video.
# Unzip the downloaded frames first, e.g.: unzip siteswap-531-frames.zip -d frames/
#
# Usage: ./ffmpeg-recipes.sh <mov|webm|overlay> <frames-dir> <fps> [juggling-clip (overlay only)]

set -eu

RECIPE="${1:?recipe required: mov|webm|overlay}"
FRAMES_DIR="${2:?frames directory required}"
FPS="${3:-30}"
CLIP="${4:-}"

case "$RECIPE" in
  mov)
    # Editor-friendly true alpha (ProRes 4444 .mov)
    ffmpeg -framerate "$FPS" -i "$FRAMES_DIR/frame_%05d.png" \
      -c:v prores_ks -profile:v 4444 -pix_fmt yuva444p10le out.mov
    ;;
  webm)
    # Web / ffmpeg alpha (VP9 WebM)
    ffmpeg -framerate "$FPS" -i "$FRAMES_DIR/frame_%05d.png" \
      -c:v libvpx-vp9 -pix_fmt yuva420p out.webm
    ;;
  overlay)
    : "${CLIP:?juggling clip path required for the overlay recipe}"
    # Direct overlay onto the juggling clip
    ffmpeg -i "$CLIP" -framerate "$FPS" -i "$FRAMES_DIR/frame_%05d.png" \
      -filter_complex overlay=0:0 out.mp4
    ;;
  *)
    echo "unknown recipe: $RECIPE (expected mov|webm|overlay)" >&2
    exit 1
    ;;
esac
