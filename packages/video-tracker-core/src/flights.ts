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
  /**
   * Nor are ones that cover less height than this, metres: a blob on a
   * sleeve or a ball resting in a hand drifts, it does not fly.
   */
  minSpanM: number
  /** Radius of the balls in the picture, pixels, when known. */
  radiusPx?: number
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
 * How far a detection may sit from a parabola and still be on it. The
 * detector's jitter sets it, but a blob's centre also shifts by a good part
 * of its radius when the ball smears, passes another or loses an edge to a
 * background of its own colour.
 */
export const flightTolerance = (options: FlightOptions): number =>
  Math.max(3.5 * options.noisePx * Math.SQRT2, 0.75 * (options.radiusPx ?? 0), 1)

/** A flight before the balls are told apart. */
export type RawFlight = Omit<Flight, 'ball'>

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
export function fitFlights(track: Track, options: FlightOptions): RawFlight[] {
  const { samples } = track
  const { gravityPx } = options
  const tolerance = flightTolerance(options)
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

  const flights: RawFlight[] = []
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
    const ends = [f.y0 + f.vy * (tThrow - t0) + (f.a * (tThrow - t0) ** 2) / 2]
    ends.push(f.y0 + f.vy * (tCatch - t0) + (f.a * (tCatch - t0) ** 2) / 2)
    const top = f.y0 - f.vy ** 2 / (2 * f.a)
    const tTop = t0 - f.vy / f.a
    const highest = tTop > tThrow && tTop < tCatch ? top : Math.min(...ends)
    if (Math.max(...ends) - highest < (options.minSpanM * gravityPx) / G) continue

    const used: Point[] = []
    for (let k = start.inlier.i; k <= end.inlier.i; k++) {
      const p = point(k)
      if (p && distance(f, t0, p) <= tolerance) used.push(p)
    }
    flights.push(
      describe(track.id, track.id, used, tThrow, tCatch, start.seen, end.seen, gravityPx),
    )
  }
  return flights
}

function describe(
  trackAtThrow: number,
  track: number,
  used: Point[],
  tThrow: number,
  tCatch: number,
  throwSeen: boolean,
  catchSeen: boolean,
  gravityPx: number,
): RawFlight {
  const final = fit(used, tThrow, gravityPx)
  const tauApex = Math.min(Math.max(-final.vy / final.a, 0), tCatch - tThrow)
  const rise = final.vy < 0 ? final.vy ** 2 / (2 * final.a) : 0
  const rms = Math.sqrt(
    used.reduce((sum, p) => sum + distance(final, tThrow, p) ** 2, 0) / used.length,
  )
  return {
    track,
    trackAtThrow,
    tThrow,
    tCatch,
    throwSeen,
    catchSeen,
    ...final,
    apex: {
      t: tThrow + tauApex,
      x: final.x0 + final.vx * tauApex,
      y: final.y0 + final.vy * tauApex + (final.a * tauApex ** 2) / 2,
    },
    heightM: (rise * G) / final.a,
    points: used.length,
    rms,
  }
}

/** The detections of a track that lie on a flight's parabola. */
function pointsOn(
  flight: RawFlight,
  track: Track,
  from: number,
  to: number,
  tolerance: number,
): Point[] {
  const points: Point[] = []
  track.samples.forEach((s, i) => {
    if (!s.detection || s.t < from || s.t > to) return
    const at = flightAt(flight, s.t)
    if (Math.hypot(at.x - s.detection.x, at.y - s.detection.y) > tolerance) return
    points.push({ i, t: s.t, x: s.detection.x, y: s.detection.y })
  })
  return points
}

/** The longest a ball may go unseen in the air and still be the same flight, seconds. */
const STITCH_GAP_SEC = 0.6

/**
 * Joins flights that are pieces of one parabola. A ball vanishes in the air
 * when it passes a background of its own colour or another ball, and the
 * tracker may pick it up again as a new track; but nothing else comes down
 * the very path it went up on, so the parabola says which pieces belong
 * together. The joined flight keeps the first piece's throw and the last
 * piece's catch, and carries the ball from one track to the other.
 */
export function stitchFlights(
  flights: RawFlight[],
  tracks: Track[],
  options: FlightOptions,
): RawFlight[] {
  const tolerance = flightTolerance(options)
  const byId = new Map(tracks.map((t) => [t.id, t]))
  const steps = tracks.flatMap((t) => t.samples.slice(1, 50).map((s, k) => s.t - t.samples[k].t))
  const frame = steps.length > 0 ? median(steps) : 0
  const out = [...flights].sort((a, b) => a.tThrow - b.tThrow)
  for (let i = 0; i < out.length; i++) {
    for (let j = i + 1; j < out.length; j++) {
      const a = out[i]
      const b = out[j]
      const gap = b.tThrow - a.tCatch
      if (gap < -1.5 * frame || gap > STITCH_GAP_SEC) continue
      // One parabola through both pieces must fit them as well as each
      // piece's own does. Comparing the two fits instead would not do: half
      // a flight says too little about gravity to extrapolate the other half.
      const points = [
        ...pointsOn(a, byId.get(a.track)!, a.tThrow, a.tCatch, tolerance),
        ...pointsOn(b, byId.get(b.track)!, b.tThrow, b.tCatch, tolerance),
      ]
      if (points.length < 6) continue
      const joint = fit(points, a.tThrow, options.gravityPx)
      const on = points.filter((p) => distance(joint, a.tThrow, p) <= 1.5 * tolerance)
      if (on.length < 0.9 * points.length) continue
      out[i] = describe(
        a.trackAtThrow,
        b.track,
        on,
        a.tThrow,
        b.tCatch,
        a.throwSeen,
        b.catchSeen,
        options.gravityPx,
      )
      out.splice(j, 1)
      j = i
    }
  }
  return out
}

/** Where a flight's ball is at time t, by its fitted parabola. */
export function flightAt(
  flight: Pick<Flight, 'tThrow' | 'x0' | 'y0' | 'vx' | 'vy' | 'a'>,
  t: number,
): { x: number; y: number } {
  const tau = t - flight.tThrow
  return {
    x: flight.x0 + flight.vx * tau,
    y: flight.y0 + flight.vy * tau + (flight.a * tau * tau) / 2,
  }
}
