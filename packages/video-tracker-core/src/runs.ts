// Where in a long video someone juggles: its runs, roughly, so that the
// analysis can be pointed at one of them instead of the whole recording.
//
// What tells juggling from everything else done between two runs (walking
// after a dropped ball, picking it up, turning round, talking) is that the
// balls are in the air: something moves above the juggler's head, again and
// again. How much moves says little: walking moves far more of the picture
// than juggling does. So every frame is compared with the one before, in a
// small grey picture, and kept as the highest row that changed in each
// column; the pose model says where the head is about once a second. A
// moment counts as juggling when most of the half second around it had
// movement above the head, and runs are cut from that as the Audio Counter
// cuts its own; what is too short to be a run is dropped.
//
// Judged on eight practice videos labelled by hand (`pnpm run bench:runs`),
// four of them only looked at once the rule was settled. Of their runs of 3 s
// and more, 184 of 185 indoors and 34 of 39 outdoors come out one for one,
// most edges within a third of a second. Shorter ones may fall under the
// minimum. A pattern that stays below the top of the head is not seen at all.

import { RunSegmenter } from '@gojuggle/audio-tracker-core/src/segmenter.ts'
import type { PoseFrame } from './types'

/** How wide the picture the movement is read from is, pixels. Enough to see a ball in the air. */
export const MOTION_WIDTH = 160
/** How often the movement is read, frames per second. */
export const MOTION_FPS = 10
/** How often the head is looked for, seconds: it moves slowly next to the balls. */
export const FACE_EVERY_SEC = 1

/** A pixel changed when its grey level moved by more than this, 0 to 255. */
const CHANGED = 18
/**
 * More of the picture than this changed: the camera moved, or the light
 * did, and whatever is above the head says nothing about balls.
 */
const CAMERA_MOVED = 0.1
/**
 * Where balls are looked for, in face radii (half the width between the
 * ears): from this far above the nose, which clears the top of the head
 * and the hair that moves with every step...
 */
const ABOVE_NOSE = 3.5
/** ...up to the top of the picture, this far to either side. */
const ASIDE = 6
/** A face this long ago, or this far ahead, seconds, still says where the head is. */
export const FACE_STALE_SEC = 3
/**
 * The head is as large as it was in the faces up to this long before and
 * after, seconds. One face alone does not say: the width between the ears
 * shrinks to nothing as the head turns, which it does whenever a dropped
 * ball is fetched, and the hair would count as balls above it...
 */
const HEAD_SEC = 10
/** ...nor the widest, as somebody comes up to the camera to stop it: three in four are smaller. */
const HEAD_SHARE = 0.75
/** Around every moment, seconds, how long is looked at to tell whether it is juggling... */
const AROUND_SEC = 0.5
/** ...and the share of that with balls above the head for it to count. */
const ACTIVE = 0.5
/** The run starts once it has counted as juggling this long, and stops once it has not, seconds. */
const EDGE_SEC = 0.8
/** Runs shorter than this are dropped, seconds, unless asked otherwise. */
const MIN_RUN_SEC = 2

/** One frame's movement in little. */
export interface MotionFrame {
  t: number
  /** For every column, the highest row that changed since the frame before; the height where none did. */
  top: Uint16Array
  /** Share of the picture that changed, 0 to 1. */
  changed: number
}

/** One run of juggling, seconds from the start of the video. */
export interface JugglingRun {
  start: number
  end: number
}

/** A picture's grey levels, from its RGBA pixels: (R + 2G + B) / 4. Fills `out` when given. */
export function toGray(rgba: ArrayLike<number>, out?: Uint8Array): Uint8Array {
  const count = rgba.length >> 2
  const gray = out && out.length >= count ? out : new Uint8Array(count)
  for (let p = 0, i = 0; p < count; p++, i += 4) {
    gray[p] = (rgba[i] + 2 * rgba[i + 1] + rgba[i + 2]) >> 2
  }
  return gray
}

/** What changed from one grey picture to the next, both `width` by `height`. */
export function motionFrame(
  before: Uint8Array,
  after: Uint8Array,
  width: number,
  height: number,
  t: number,
): MotionFrame {
  const top = new Uint16Array(width).fill(height)
  let changed = 0
  for (let y = 0; y < height; y++) {
    const row = y * width
    for (let x = 0; x < width; x++) {
      const d = after[row + x] - before[row + x]
      if (d > CHANGED || d < -CHANGED) {
        changed++
        if (top[x] === height) top[x] = y
      }
    }
  }
  return { t, top, changed: changed / (width * height) }
}

/** A head: the nose, and half the width between the ears. */
type Head = NonNullable<PoseFrame['face']>

/**
 * Whether something moved above the head in this frame: a ball, as far as
 * a frame can tell. The head is in pixels of the motion picture. Where it
 * was seen in two places, before and after the frame, it may be anywhere
 * between them, so it takes movement above the higher one.
 */
export function aboveHead(frame: MotionFrame, ...heads: Head[]): boolean {
  if (heads.length === 0 || frame.changed > CAMERA_MOVED) return false
  const below = Math.min(...heads.map((h) => h.y - ABOVE_NOSE * h.r))
  const from = Math.max(0, Math.floor(Math.min(...heads.map((h) => h.x - ASIDE * h.r))))
  const to = Math.ceil(Math.max(...heads.map((h) => h.x + ASIDE * h.r)))
  for (let x = from; x <= Math.min(frame.top.length - 1, to); x++) {
    if (frame.top[x] < below) return true
  }
  return false
}

/** The heads in the frames that have one, each as large as the ones around it say it is. */
function headsIn(poses: PoseFrame[]): (Head & { t: number })[] {
  const seen = poses.flatMap(({ t, face }) => (face ? [{ t, ...face }] : []))
  return seen.map((head) => {
    const sizes = seen
      .filter((other) => Math.abs(other.t - head.t) <= HEAD_SEC)
      .map((other) => other.r)
      .sort((a, b) => a - b)
    return { ...head, r: sizes[Math.min(sizes.length - 1, Math.floor(HEAD_SHARE * sizes.length))] }
  })
}

/**
 * The runs in a video, from its frames' movement and the faces the pose
 * model found, in increasing time, both in pixels of the motion picture.
 * With a smaller `minRunSec` short attempts count too, and so does more that
 * is no juggling.
 */
export function findRuns(
  frames: MotionFrame[],
  poses: PoseFrame[],
  minRunSec = MIN_RUN_SEC,
): JugglingRun[] {
  if (frames.length < 2) return []
  const heads = headsIn(poses)
  const gaps = frames
    .slice(1)
    .map((f, k) => f.t - frames[k].t)
    .sort((a, b) => a - b)
  const step = gaps[gaps.length >> 1]
  const around = Math.max(1, Math.round(AROUND_SEC / step))
  const segmenter = new RunSegmenter(step, {
    threshold: ACTIVE,
    onOutputs: Math.max(1, Math.round(EDGE_SEC / step)),
    offOutputs: Math.max(1, Math.round(EDGE_SEC / step)),
    minRunSec,
  })
  let next = 0
  const inAir = frames.map((frame) => {
    while (next < heads.length && heads[next].t <= frame.t) next++
    const near = heads
      .slice(Math.max(0, next - 1), next + 1)
      .filter((head) => Math.abs(head.t - frame.t) <= FACE_STALE_SEC)
    return aboveHead(frame, ...near) ? 1 : 0
  })
  const runs: JugglingRun[] = []
  const last = frames[frames.length - 1].t
  const keep = (events: ReturnType<RunSegmenter['update']>) => {
    for (const e of events) {
      if (e.type !== 'runEnded') continue
      // An edge is put half a step or more beyond the frames it was read
      // from, which at either end of the video would be outside it.
      runs.push({ start: Math.max(0, e.start), end: Math.min(last, e.end) })
    }
  }
  // How many of the last frames had balls in the air says what the moment
  // in the middle of them was, up to the last moments of the video.
  let count = 0
  for (let i = 0; i < frames.length + around - 1; i++) {
    count += (inAir[i] ?? 0) - (inAir[i - around] ?? 0)
    const t = frames[i]?.t ?? last + (i - frames.length + 1) * step
    keep(segmenter.update(count / around, t - ((around - 1) / 2) * step))
  }
  keep(segmenter.flush())
  return runs
}
