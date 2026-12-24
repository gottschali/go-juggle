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
// moment counts as juggling when most of the second before it had movement
// above the head, and runs are cut from that as the Audio Counter cuts its
// own: quick to start, slow to stop, too short to be a run is dropped.
//
// Judged on a 17 minute session with 32 labelled runs (all 32 found, three
// short extra ones, edges about a second off) and on 21 single-run clips
// from other places, indoors and out.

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
/** A face this long ago, seconds, still says where the head is. */
const FACE_STALE_SEC = 3
/** Share of the last second with balls above the head for the moment to count as juggling. */
const ACTIVE = 0.5
/** The run starts once it has counted as juggling this long, and stops once it has not, seconds. */
const EDGE_SEC = 1
/** Runs shorter than this are dropped, seconds. */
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

/**
 * Whether something moved above the head in this frame: a ball, as far as
 * a frame can tell. The face is in pixels of the motion picture.
 */
export function aboveHead(frame: MotionFrame, face: { x: number; y: number; r: number }): boolean {
  if (frame.changed > CAMERA_MOVED) return false
  const below = face.y - ABOVE_NOSE * face.r
  const from = Math.max(0, Math.floor(face.x - ASIDE * face.r))
  const to = Math.min(frame.top.length - 1, Math.ceil(face.x + ASIDE * face.r))
  for (let x = from; x <= to; x++) if (frame.top[x] < below) return true
  return false
}

/**
 * The runs in a video, from its frames' movement and the faces the pose
 * model found, in increasing time, both in pixels of the motion picture.
 */
export function findRuns(frames: MotionFrame[], poses: PoseFrame[]): JugglingRun[] {
  if (frames.length < 2) return []
  const faces = poses.filter((p) => p.face !== undefined)
  const gaps = frames
    .slice(1)
    .map((f, k) => f.t - frames[k].t)
    .sort((a, b) => a - b)
  const step = gaps[gaps.length >> 1]
  const perSecond = Math.max(1, Math.round(1 / step))
  const segmenter = new RunSegmenter(step, {
    threshold: ACTIVE,
    onOutputs: Math.max(1, Math.round(EDGE_SEC / step)),
    offOutputs: Math.max(1, Math.round(EDGE_SEC / step)),
    minRunSec: MIN_RUN_SEC,
  })
  const runs: JugglingRun[] = []
  const keep = (events: ReturnType<RunSegmenter['update']>) => {
    for (const e of events) if (e.type === 'runEnded') runs.push({ start: e.start, end: e.end })
  }
  // The last second's answers, as a ring.
  const recent = new Uint8Array(perSecond)
  let inAir = 0
  let next = 0
  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i]
    // The head as last seen, or as first seen for the frames before that.
    while (next < faces.length && faces[next].t <= frame.t) next++
    const seen = faces[next - 1] ?? faces[next]
    const face = seen && Math.abs(seen.t - frame.t) <= FACE_STALE_SEC ? seen.face : undefined
    const up = face && aboveHead(frame, face) ? 1 : 0
    inAir += up - recent[i % perSecond]
    recent[i % perSecond] = up
    keep(segmenter.update(inAir / Math.min(i + 1, perSecond), frame.t))
  }
  keep(segmenter.flush())
  return runs
}
