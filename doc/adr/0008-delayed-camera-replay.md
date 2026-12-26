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
So "run it on the segment" means: hand it a clip after Stop. The analysis
needs nothing live; finding the runs of juggling does (see below).

## Decision

Browser only, no server, nothing uploaded (the same promise as the Video
Tracker). It is a mode of the one video app, not a second app: the Video
Tracker mini app (`/apps/video`) gets a "Practice" entry beside "Open a
video", and the live view, the replay and the analysis share one page. The
practice code is its own lazy chunk inside it, so the Video Tracker's first
load does not grow. iPhone and iPad are first-class targets (see Mobile).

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
snapshot is muxed to a Blob. The format is always MP4 with H.264: it is the
one every iPhone and iPad plays and that the Photos and Files apps open (a
small muxer library, lazy loaded, for example mediabunny, to be checked
against `check-bundle-size.mjs`) and played in a normal `<video loop>` from an object
URL. That gives, for free: scrubbing, 0.25x to 1x speed, frame stepping,
looping, mirror. Default loop range is the last drop (below), or the last D
seconds where none was found; the timeline lets the user widen it back into
the buffer.

Trim handles on the timeline (the same Start here / End here idea as the
Video Tracker) set the range. Download re-muxes the chosen range: cut at the
keyframe before the start and let the decoder skip, or re-encode only the
first GOP; an edit list handles the exact start in MP4. Cheapest first
version: cut at keyframe boundaries (1 s precision) and say so.

Downloading: an anchor with `download` on desktop and Android; on iOS, where
that saves to Files, also offer the share sheet (`navigator.share({ files })`)
so "Save Video" can put it in the gallery. Clips are only downloaded; the app
stores no video. Linking an external video or one from the user's own gallery
is a separate, later idea (today's "open a video" already takes a picked file
or a URL).

### Runs, found while filming

Stop opens on the last drop: from 5 s before it to 1 s after. The last drop
ends the last stretch with balls in the air, even one of a second or two that
is too short to be listed as a run. Such a stretch can also be the walk to the
screen, so the range reaches back to a run that ended up to 10 s before it.
When nothing ended within D and 10 s more, Stop opens on the last D seconds: a
pattern that stays below the head is not seen, and an old run is not what the
juggler came to look at.

For that the runs have to be known the moment Stop is pressed. Scanning the
snapshot after it is too slow (38 s for 2 minutes of 720p on a laptop, most of
it decoding), and the picture would jump while it is watched.

So `RunWatch` looks at the frames as they are recorded: ten a second in a
small grey picture, and one a second through the pose model in its worker,
about 80 ms of work each per second of video on that laptop. At Stop only
the rule is left to run, under 50 ms. In the hand-labelled videos, with Stop
pressed 3, 5 or 8 s after a run, the range held the drop after 236 of 236 runs
of 3 s and more, and after 39 of 43 shorter ones.

The model takes 2 to 3 s to load, longer on a first visit. The movement is
read from the first frame all the same, since the first head found also says
where it was up to 3 s before. When the model comes later than that, the
replay is scanned after Stop, so that no run is missing from its timeline.

It can be switched off, and is off on phones until its cost in battery and
frame rate has been tried there. Without it, or where the model cannot run in
a worker, a replay opens on the last D seconds and is scanned after Stop,
which adds the runs to the timeline but does not move the picture.

### Analysis hand-off

"Analyze" passes the Blob (and the trim range as start and end) to the Video
Tracker. It already takes a source URL and a time range, so the work is a
small shared in-memory handoff (a module-level store keyed by route state,
object URL kept alive), not a new pipeline. The tracker likes a fixed camera
and contrast against the background, which a propped-up laptop or phone gives.

### Mobile

- iOS and iPadOS 16.4 and later are the baseline: WebCodecs video, hardware
  H.264 encoding, `requestVideoFrameCallback` and the wake lock exist there.
  Safari is the strictest on memory (a tab is killed under pressure, without
  warning) and on camera permission, so on iOS the buffer defaults to 480p
  and 30 s, the meter's estimate is conservative, and the hidden camera video
  needs `playsInline`, `muted` and `autoplay`. Trying this on a real iPhone
  and iPad comes before desktop polish. Older iOS gets a "please update"
  notice; the MediaRecorder path is not built.
- HTTPS, a user gesture to start, `playsInline` and `muted` on the video.
  `getUserMedia` stops when the tab is backgrounded or the screen locks:
  request a screen wake lock, warn when the stream ends.
- Cap to 720p and 30 fps on phones, 480p when the encoder falls behind
  (watch `encodeQueueSize`). Hardware H.264 keeps heat and battery sane.
  Long sessions heat phones; show an elapsed-time hint.
- A phone propped up filming you cannot be tapped from where you stand: a
  big Stop target, space bar on desktop, and a delay long enough to reach it.
  Hands-free stop is not planned (owner: not important); the delay and a
  buffer longer than the delay are what make walking to the screen work.
- Back camera shows no screen, so the usual use is the front camera with
  mirror on, or a laptop. Orientation lock is not reliable; the layout must
  survive rotation.
- Chrome, Edge, Firefox desktop and Safari 16.4 and later have what is
  needed (to be confirmed on devices); feature-detect, and without it show a
  plain "not supported in this browser" state.

## Phasing

1. Delayed view with mirror, delay slider, buffer meter, tried on an iPhone.
2. Stop and loop snapshot in a `<video>`, speed and scrub.
3. Trim and download.
4. Hand-off to the Video Tracker (same page).
5. Later: links to external or gallery videos, clip storage.

## Decided with the owner (2026-12-06)

- iOS and iPad matter: Safari 16.4 and later is the baseline, tested on device.
- Clips are only downloaded; the app has no video storage.
- One video app: practice mode lives inside the Video Tracker app.
- Hands-free stop: not needed.

## Open questions

- Is 1 s keyframe precision for downloads fine, or is frame-exact cutting
  worth a re-encode?
- Muxer dependency: which one, given the bundle-size budget?
- Is "please update" enough for iOS below 16.4, or is a MediaRecorder
  fallback worth building? (This ADR says no.)
- Audio: leave it out (default here, avoids echo and permission prompts)?
