import { leastSquares } from './linalg'
import type { Detection, DetectionFrame } from './types'

/** A path is followed for this long, seconds, and for at least this many frames. */
const PATH_SEC = 0.2
const PATH_FRAMES = 6
/** How far from where it should be the next detection of a path may lie, pixels. */
const NEAR_PX = 2.5
/** A blob that moves less than this from one frame to the next is not followed, pixels. */
const STILL_PX = 1
/** Nor one that moves more than this share of the picture's extent. */
const FAR_SHARE = 0.25
/** How far a path's detections may lie from the parabola through them, pixels (RMS). */
const SMOOTH_PX = 1
/** Paths wanted before their gravity is believed, and as many as are looked for. */
const ENOUGH = 8
const PLENTY = 400
/** More blobs than this in a frame and no path is started there. */
const CROWD = 100

const median = (values: number[]): number => [...values].sort((a, b) => a - b)[values.length >> 1]

/**
 * Gravity as the camera sees it, pixels/s^2, from the detections alone:
 * what a ball in the air shows whoever follows it for a fifth of a second.
 *
 * The size of the blobs says little about the scale. Most blobs in a
 * picture are not balls, and a juggler filmed from two metres has balls
 * three pixels wide where one filmed from the hip has them thirty. Free
 * fall is the one thing in the picture with a known size, so short paths
 * are followed from frame to frame, each detection where the two before
 * it say it should be, give or take what gravity may add. A parabola is
 * put through each path, and the acceleration most of them share is
 * gravity: hands and sleeves move too, every one differently.
 */
export function gravityFromPaths(frames: DetectionFrame[]): number | undefined {
  if (frames.length < PATH_FRAMES + 1) return undefined
  let low = Infinity
  let high = -Infinity
  for (const frame of frames) {
    for (const d of frame.detections) {
      low = Math.min(low, d.x, d.y)
      high = Math.max(high, d.x, d.y)
    }
  }
  const farPx = FAR_SHARE * (high - low)
  const found: { a: number; travel: number }[] = []
  const used = new Set<Detection>()
  for (let k = 0; k + PATH_FRAMES < frames.length && found.length < PLENTY; k++) {
    // A picture full of blobs (grass in the wind) has paths of every kind, and too many to try.
    if (frames[k].detections.length > CROWD) continue
    for (const first of frames[k].detections) {
      if (used.has(first)) continue
      for (const second of frames[k + 1].detections) {
        const step = Math.hypot(second.x - first.x, second.y - first.y)
        if (step < STILL_PX || step > farPx || used.has(second)) continue
        const path = [first, second]
        const times = [frames[k].t, frames[k + 1].t]
        for (
          let n = k + 2;
          n < frames.length && times[times.length - 1] - times[0] < PATH_SEC;
          n++
        ) {
          const [a, b] = path.slice(-2)
          const [ta, tb] = times.slice(-2)
          const ahead = (frames[n].t - tb) / (tb - ta)
          // Where it would be with no force on it; gravity only adds downwards.
          const x = b.x + (b.x - a.x) * ahead
          const y = b.y + (b.y - a.y) * ahead
          let next: Detection | undefined
          let nearest = Infinity
          for (const d of frames[n].detections) {
            const below = d.y - y
            if (Math.abs(d.x - x) > NEAR_PX || below < -NEAR_PX || below > 0.5 * step + NEAR_PX) {
              continue
            }
            const off = Math.hypot(d.x - x, below)
            if (off < nearest) {
              nearest = off
              next = d
            }
          }
          if (!next) break
          path.push(next)
          times.push(frames[n].t)
        }
        if (path.length < PATH_FRAMES || times[times.length - 1] - times[0] < PATH_SEC) continue
        const tau = times.map((t) => t - times[0])
        const [y0, vy, a] = leastSquares(
          tau.map((t) => [1, t, (t * t) / 2]),
          path.map((d) => d.y),
        )
        const [x0, vx] = leastSquares(
          tau.map((t) => [1, t]),
          path.map((d) => d.x),
        )
        const rms = Math.sqrt(
          path.reduce(
            (sum, d, i) =>
              sum +
              (x0 + vx * tau[i] - d.x) ** 2 +
              (y0 + vy * tau[i] + (a * tau[i] ** 2) / 2 - d.y) ** 2,
            0,
          ) / path.length,
        )
        if (rms > SMOOTH_PX || a <= 0) continue
        found.push({
          a,
          travel: Math.hypot(path[path.length - 1].x - first.x, path[path.length - 1].y - first.y),
        })
        for (const d of path) used.add(d)
        break
      }
    }
  }
  if (found.length < ENOUGH) return undefined
  // The value most paths agree on, to within a fifth: the stretch of them
  // in order that travelled furthest in all, and its middle. A ball goes
  // far in a fifth of a second; what else moves smoothly, a sleeve or a
  // shadow, barely does, however many of them there are.
  found.sort((p, q) => p.a - q.a)
  let best = { travel: 0, from: 0, to: 0 }
  for (let from = 0, to = 0, travel = 0; from < found.length; from++) {
    while (to < found.length && found[to].a <= 1.2 * found[from].a) travel += found[to++].travel
    if (to - from >= ENOUGH && travel > best.travel) best = { travel, from, to }
    travel -= found[from].travel
  }
  if (best.to === 0) return undefined
  return median(found.slice(best.from, best.to).map((path) => path.a))
}
