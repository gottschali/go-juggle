# ADR 0008: Delayed camera replay for practice

- Status: proposed
- Date: 2026-12-06
- Issues: none yet

## Context

A juggler practising alone cannot watch themselves. Filming and rewatching
costs a round trip per attempt. A known fix (a friend's laptop app) is a live
camera view shown with a constant delay, say 10 s: the juggler drops, walks to
the screen, and the mistake is still on its way to being shown. They then stop
it, loop the last stretch and look at what went wrong.

Wanted:

1. A camera view that lags the live picture by a configurable constant.
2. Stop, then loop only the recorded past.
3. Mirror option.
4. Bonus: pick a stretch on a timeline, download it as a video.
5. Bonus: run the analysis model on that stretch.

The analysis model is the Video Tracker (`packages/video-tracker-core` and
`-react`, panel `VideoTrackerPanel.tsx`): ball detection against a median
background, an IMM Kalman tracker, flight fitting, optional pose model in a
worker. It reads a video file or element, in the browser, already supports
cropping in space and time (`region`, start and end), and is not real time.
So "run it on the segment" means: hand it a clip after Stop. Nothing needs
the model live.

## Decision

Browser only, no server, nothing uploaded (the same promise as the Video
Tracker). A new mini app in `appRegistry.ts`, so it is its own lazy chunk.

### Buffer: an encoded ring, not raw frames

Raw frames do not fit, and a camera stalls if you hold its frames:

| Buffer of 30 fps video | raw I420 | encoded (about 4 Mbit/s at 720p) |
| ---------------------- | -------- | -------------------------------- |
| 10 s, 720p             | 415 MB   | 5 MB                             |
| 60 s, 720p             | 2.5 GB   | 30 MB                            |
| 60 s, 480p             | 830 MB   | 15 MB                            |

So: `getUserMedia` into a hidden `<video>`; each frame via
`requestVideoFrameCallback` becomes a `VideoFrame`, goes to a WebCodecs
`VideoEncoder` (H.264 where hardware encodes, else VP9/VP8; a keyframe every
second), and is closed at once. The encoder output (`EncodedVideoChunk`s with
timestamps) goes into a ring. Eviction drops the oldest whole GOP once the
span exceeds the buffer length B.

(`MediaRecorder` was considered: its chunks are not independently playable,
so a rolling window needs stop/start segments with gaps or Media Source
Extensions plumbing. WebCodecs gives exact timestamps and cheap slicing.)

### Delayed view

Chunks older than `now - D` are fed to a `VideoDecoder` and the output frames
drawn on a canvas when due (`frame.timestamp + D <= now`). D is a slider
(3 to 30 s, default 10). B is at least D and defaults to 60 s, capped by a
memory estimate from the measured bitrate. The UI shows the buffer fill
("48 s of 60 s"). Before D seconds exist the view shows a countdown.

Mirror is a CSS `scaleX(-1)` on the canvas and, in replay, on the `<video>`.
A saved clip is not mirrored unless asked (the analysis does not care, but a
shared clip would show the wrong hand).

### Stop, loop, save

Stop freezes the view and snapshots the ring (chunk references, so eviction
cannot hurt it) from the last keyframe at or before `now - B'` to now. The
snapshot is muxed to a Blob (MP4 for H.264, WebM for VP8/VP9; a small muxer
library, lazy loaded, for example mediabunny, to be checked against
`check-bundle-size.mjs`) and played in a normal `<video loop>` from an object
URL. That gives, for free: scrubbing, 0.25x to 1x speed, frame stepping,
looping, mirror. Default loop range is the last D seconds; the timeline lets
the user widen it back into the buffer.

Trim handles on the timeline (the same Start here / End here idea as the
Video Tracker) set the range. Download re-muxes the chosen range: cut at the
keyframe before the start and let the decoder skip, or re-encode only the
first GOP; an edit list handles the exact start in MP4. Cheapest first
version: cut at keyframe boundaries (1 s precision) and say so.

### Analysis hand-off

"Analyze" passes the Blob (and the trim range as start and end) to the Video
Tracker. It already takes a source URL and a time range, so the work is a
small shared in-memory handoff (a module-level store keyed by route state,
object URL kept alive), not a new pipeline. The tracker likes a fixed camera
and contrast against the background, which a propped-up laptop or phone gives.

### Mobile

- HTTPS, a user gesture to start, `playsInline` and `muted` on the video.
  `getUserMedia` stops when the tab is backgrounded or the screen locks:
  request a screen wake lock, warn when the stream ends.
- Cap to 720p and 30 fps on phones, 480p when the encoder falls behind
  (watch `encodeQueueSize`). Hardware H.264 keeps heat and battery sane.
  Long sessions heat phones; show an elapsed-time hint.
- A phone propped up filming you cannot be tapped from where you stand: a
  big Stop target, space bar on desktop, and a delay long enough to reach it.
  Hands-free stop (clap or voice through the existing audio tracker, or a
  Bluetooth clicker as a keyboard) is a later add-on.
- Back camera shows no screen, so the usual use is the front camera with
  mirror on, or a laptop. Orientation lock is not reliable; the layout must
  survive rotation.
- Safari: `VideoEncoder` since 16.4, `requestVideoFrameCallback` since 15.4;
  Firefox desktop has WebCodecs. Feature-detect; without it show a plain
  "not supported in this browser" state in v1.

## Phasing

1. Delayed view with mirror, delay slider, buffer meter.
2. Stop and loop snapshot in a `<video>`, speed and scrub.
3. Trim and download.
4. Hand-off to the Video Tracker.
5. Later: hands-free stop, save clips to the practice log, MediaRecorder
   fallback for browsers without WebCodecs.

## Open questions

- Is a WebCodecs-only v1 acceptable, or must older Safari and iOS work from
  day one (that needs the MediaRecorder plus MSE path)?
- Is 1 s keyframe precision for downloads fine, or is frame-exact cutting
  worth a re-encode?
- Should a clip be kept (IndexedDB, attached to a practice session in the
  log) or only downloaded?
- Audio: leave it out (default here, avoids echo and permission prompts)?
- Where should hands-free Stop go first: clap detection, voice, or a
  Bluetooth button?
- Muxer dependency: which one, given the bundle-size budget?
- Should the delayed view live inside the Video Tracker app or stay its own
  mini app (this ADR assumes its own)?
