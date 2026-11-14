import { leastSquares } from './linalg'
import { G } from './tracker'
import type { Flight, Track } from './types'

export interface FlightOptions {
  /** Gravity as the camera sees it, pixels/s^2: what a flight too short to tell is fitted with. */
  gravityPx: number
  /** Standard deviation of the detections' position noise, pixels (see detectionNoise). */
  noisePx: number
  /** Shorter airborne stretches than this are not flights, seconds. */
  minFlightSec: number
}

interface Point {
  /** Index of the sample in the track. */
  i: number
  t: number
  x: number
  y: number
}

interface Fit {
  x0: number
  vx: number
  y0: number
  vy: number
  a: number
}

/** Detections a flight needs before its own gravity is fitted rather than assumed. */
const FREE_GRAVITY_POINTS = 8
/** The stretch a flight is first recognised on, seconds, and the fewest detections in it. */
const SEED_SEC = 0.12
const SEED_POINTS = 5
/** A ball unseen for longer than this, seconds, is in a hand: the flight ends there. */
const HIDDEN_SEC = 0.05
/** Gravity a stretch may show, relative to the expected one, and still be free fall. */
const GRAVITY_RANGE = [0.5, 1.7]

function quadratic(points: Point[], t0: number): Fit {
  const taus = points.map((p) => p.t - t0)
  const [x0, vx] = leastSquares(
    taus.map((tau) => [1, tau]),
    points.map((p) => p.x),
  )
  const [y0, vy, a] = leastSquares(
    taus.map((tau) => [1, tau, (tau * tau) / 2]),
    points.map((p) => p.y),
  )
  return { x0, vx, y0, vy, a }
}

function fit(points: Point[], t0: number, gravityPx: number): Fit {
  if (points.length >= FREE_GRAVITY_POINTS) {
    const free = quadratic(points, t0)
    if (free.a > GRAVITY_RANGE[0] * gravityPx && free.a < GRAVITY_RANGE[1] * gravityPx) return free
  }
  const taus = points.map((p) => p.t - t0)
  const [x0, vx] = leastSquares(
    taus.map((tau) => [1, tau]),
    points.map((p) => p.x),
  )
  const [y0, vy] = leastSquares(
    taus.map((tau) => [1, tau]),
    points.map((p, k) => p.y - (gravityPx * taus[k] ** 2) / 2),
  )
  return { x0, vx, y0, vy, a: gravityPx }
}

function distance(f: Fit, t0: number, p: Point): number {
  const tau = p.t - t0
  return Math.hypot(f.x0 + f.vx * tau - p.x, f.y0 + f.vy * tau + (f.a * tau * tau) / 2 - p.y)
}

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[sorted.length >> 1]
}

/**
 * How noisy the detections are, pixels per axis: the median misfit of a
 * free parabola over every run of five consecutive detections. Five frames
 * are short enough for a hand's path to look like a parabola too, so what
 * is left is the detector's jitter.
 */
export function detectionNoise(tracks: Track[]): number | undefined {
  const misfits: number[] = []
  for (const track of tracks) {
    const { samples } = track
    for (let i = 0; i + 5 <= samples.length; i++) {
      const points: Point[] = []
      for (let k = i; k < i + 5; k++) {
        const d = samples[k].detection
        if (d) points.push({ i: k, t: samples[k].t, x: d.x, y: d.y })
      }
      if (points.length < 5) continue
      const f = quadratic(points, points[0].t)
      const sum = points.reduce((s, p) => s + distance(f, points[0].t, p) ** 2, 0)
      // Ten coordinates less five fitted parameters.
      misfits.push(Math.sqrt(sum / 5))
    }
  }
  return misfits.length > 0 ? median(misfits) : undefined
}

/**
 * The flights of one ball, each a parabola through its raw detections. This
 * is the non-causal step that gives the precision: a least squares fit over
 * a whole flight is the best smoother of free fall there is, with sub-pixel
 * apex heights.
 *
 * A flight is found where a short run of detections falls the way gravity
 * says, grown for as long as the detections stay on its parabola, and then
 * bounded where they leave it: that is the throw and the catch.
 *
 * The paper reads throws off the filter's in-hand probability. That works
 * with a hand that jerks the ball about; a smooth, low pattern keeps the
 * filter airborne through the hand, while the path still leaves the
 * parabola, so the parabola decides here.
 */
export function fitFlights(track: Track, options: FlightOptions): Flight[] {
  const { samples } = track
  const { gravityPx, noisePx } = options
  const tolerance = Math.max(3.5 * noisePx * Math.SQRT2, 1)
  const point = (i: number): Point | undefined => {
    const d = samples[i]?.detection
    return d ? { i, t: samples[i].t, x: d.x, y: d.y } : undefined
  }

  /** The run of detections a flight could start from at sample i, if there is one. */
  const seedAt = (i: number): Point[] | undefined => {
    const points: Point[] = []
    let lastT = samples[i].t
    for (let k = i; k < samples.length; k++) {
      const p = point(k)
      if (!p) {
        if (samples[k].t - lastT > HIDDEN_SEC) return undefined
        continue
      }
      points.push(p)
      lastT = p.t
      if (p.t - points[0].t >= SEED_SEC && points.length >= SEED_POINTS) break
    }
    if (points.length < SEED_POINTS || lastT - points[0].t < SEED_SEC) return undefined
    const f = quadratic(points, points[0].t)
    if (f.a < GRAVITY_RANGE[0] * gravityPx || f.a > GRAVITY_RANGE[1] * gravityPx) return undefined
    return points.every((p) => distance(f, points[0].t, p) <= tolerance) ? points : undefined
  }

  /**
   * Walks from a flight's edge outwards to where the ball leaves the
   * parabola. Once it has, the distance from the parabola grows with the
   * square of the time since (the hand adds a roughly constant
   * acceleration), so two detections off the parabola say when it left, to
   * better than a frame.
   */
  const boundary = (f: Fit, t0: number, from: Point, step: -1 | 1) => {
    let inlier = from
    for (let k = from.i + step; k >= 0 && k < samples.length; k += step) {
      const p = point(k)
      if (!p) {
        if (Math.abs(samples[k].t - inlier.t) > HIDDEN_SEC) {
          return { t: (inlier.t + samples[inlier.i + step].t) / 2, inlier, seen: true }
        }
        continue
      }
      const r1 = distance(f, t0, p)
      if (r1 <= tolerance) {
        inlier = p
        continue
      }
      const beyond = point(k + step)
      const r2 = beyond ? distance(f, t0, beyond) : 0
      // One stray detection with the path back on the parabola after it.
      if (beyond && r2 <= tolerance) continue
      let t = (inlier.t + p.t) / 2
      if (beyond && r2 > r1) {
        const left = p.t - (Math.sqrt(r1) * (beyond.t - p.t)) / (Math.sqrt(r2) - Math.sqrt(r1))
        const reach = Math.abs(p.t - inlier.t)
        t =
          step < 0
            ? Math.min(Math.max(left, p.t), inlier.t + reach)
            : Math.max(Math.min(left, p.t), inlier.t - reach)
      }
      return { t, inlier, seen: true }
    }
    // The track begins or ends mid flight.
    return { t: inlier.t, inlier, seen: false }
  }

  const flights: Flight[] = []
  let i = 0
  while (i < samples.length) {
    let points = seedAt(i)
    if (!points) {
      i++
      continue
    }
    const t0 = points[0].t
    let f = fit(points, t0, gravityPx)
    for (const step of [-1, 1] as const) {
      let hiddenSince: number | undefined
      for (let k = (step < 0 ? points[0].i : points[points.length - 1].i) + step; ; k += step) {
        if (k < i || k >= samples.length) break
        const next = point(k)
        if (!next) {
          hiddenSince ??= samples[k].t
          if (Math.abs(samples[k].t - hiddenSince) > HIDDEN_SEC) break
          continue
        }
        if (distance(f, t0, next) > tolerance) break
        hiddenSince = undefined
        points = step < 0 ? [next, ...points] : [...points, next]
        f = fit(points, t0, gravityPx)
      }
    }
    // The outermost points may already feel the hand: fit without them, then
    // find where the path leaves that parabola.
    const edge = Math.min(2, Math.max(0, (points.length - 6) >> 1))
    const core = points.slice(edge, points.length - edge)
    f = fit(core, t0, gravityPx)
    const start = boundary(f, t0, core[0], -1)
    const end = boundary(f, t0, core[core.length - 1], 1)
    i = Math.max(end.inlier.i, points[points.length - 1].i) + 1
    const tThrow = start.t
    const tCatch = end.t
    if (tCatch - tThrow < options.minFlightSec) continue

    const used: Point[] = []
    for (let k = start.inlier.i; k <= end.inlier.i; k++) {
      const p = point(k)
      if (p && distance(f, t0, p) <= tolerance) used.push(p)
    }
    const final = fit(used, tThrow, gravityPx)
    const tauApex = Math.min(Math.max(-final.vy / final.a, 0), tCatch - tThrow)
    const rise = final.vy < 0 ? final.vy ** 2 / (2 * final.a) : 0
    const rms = Math.sqrt(
      used.reduce((sum, p) => sum + distance(final, tThrow, p) ** 2, 0) / used.length,
    )
    flights.push({
      track: track.id,
      tThrow,
      tCatch,
      throwSeen: start.seen,
      catchSeen: end.seen,
      ...final,
      apex: {
        t: tThrow + tauApex,
        x: final.x0 + final.vx * tauApex,
        y: final.y0 + final.vy * tauApex + (final.a * tauApex ** 2) / 2,
      },
      heightM: (rise * G) / final.a,
      points: used.length,
      rms,
    })
  }
  return flights
}

/** Where a flight's ball is at time t, by its fitted parabola. */
export function flightAt(flight: Flight, t: number): { x: number; y: number } {
  const tau = t - flight.tThrow
  return {
    x: flight.x0 + flight.vx * tau,
    y: flight.y0 + flight.vy * tau + (flight.a * tau * tau) / 2,
  }
}
