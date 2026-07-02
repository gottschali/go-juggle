#!/usr/bin/env sh
# ffmpeg recipes for turning the animator's PNG frame sequence into overlay-ready video.
# Unzip the downloaded frames first, e.g.: unzip siteswap-531-frames.zip -d frames/
#
# Usage: ./ffmpeg-recipes.sh <mov|webm|overlay> <frames-dir> <fps> [juggling-clip (overlay only)]
#
# COMPATIBILITY NOTE: mov and webm below embed a real alpha (transparency) channel.
# That only renders correctly in tools built to decode it: mov (ProRes 4444) needs a
# professional NLE (Premiere, DaVinci Resolve, Final Cut) or QuickTime Player on macOS;
# webm (VP9 alpha) only renders correctly in a browser's <video> element (verified: a
# Chromium <video> decodes it with correct transparency) or specialized tools with VP9
# alpha support. Virtually no generic media player and NO mobile app (Instagram Edits,
# CapCut, etc.) supports alpha-channel video import — they will show it as an opaque
# black background, which is not a bug in these files, just an unsupported format for
# that consumer. If your goal is importing into a mobile/social editing app, use the
# `overlay` recipe instead: it bakes the animation directly onto your juggling clip via
# ffmpeg, producing a normal opaque MP4 with zero transparency dependency.

set -eu

RECIPE="${1:?recipe required: mov|webm|overlay}"
FRAMES_DIR="${2:?frames directory required}"
FPS="${3:-30}"
CLIP="${4:-}"

case "$RECIPE" in
  mov)
    # True alpha, for professional NLEs / QuickTime Player (ProRes 4444 .mov)
    ffmpeg -framerate "$FPS" -i "$FRAMES_DIR/frame_%05d.png" \
      -c:v prores_ks -profile:v 4444 -pix_fmt yuva444p10le out.mov
    ;;
  webm)
    # True alpha, for browser <video> playback (VP9 WebM). -auto-alt-ref 0 avoids a
    # known libvpx-vp9 alt-ref bug that can corrupt the alpha channel on some encodes.
    ffmpeg -framerate "$FPS" -i "$FRAMES_DIR/frame_%05d.png" \
      -c:v libvpx-vp9 -pix_fmt yuva420p -auto-alt-ref 0 out.webm
    ;;
  overlay)
    : "${CLIP:?juggling clip path required for the overlay recipe}"
    # Bakes the animation directly onto the juggling clip: a normal opaque H.264/AAC
    # MP4, no transparency dependency, works in any mobile/social editing app.
    # - eof_action=pass: once the (usually much shorter) animation frames run out, the
    #   overlay cleanly disappears and the clip continues normally, instead of freezing
    #   on the last animation frame for the rest of the video.
    # - explicit -map: keeps the clip's original audio track (optional via `?`, so this
    #   doesn't fail on a silent clip); explicit -c:v/-c:a avoid relying on ffmpeg's
    #   default codec selection, for maximum import compatibility.
    ffmpeg -i "$CLIP" -framerate "$FPS" -i "$FRAMES_DIR/frame_%05d.png" \
      -filter_complex "[0:v][1:v]overlay=0:0:eof_action=pass[v]" \
      -map "[v]" -map "0:a?" \
      -c:v libx264 -pix_fmt yuv420p -c:a aac \
      out.mp4
    ;;
  *)
    echo "unknown recipe: $RECIPE (expected mov|webm|overlay)" >&2
    exit 1
    ;;
esac
