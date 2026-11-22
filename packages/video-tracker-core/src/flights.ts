import { leastSquares } from './linalg'
import { G } from './tracker'
import type { Detection, DetectionFrame, Flight, Track } from './types'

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
  /** Radius of a ball of the usual size at the clip's scale, pixels, when known. */
  ballPx?: number
}

/** A flight before the balls are told apart. */
export type RawFlight = Omit<Flight, 'ball'>

interface Point {
  t: number
  x: number
  y: number
}

/** A detection as a point of a flight: which frame it is in, and the detection itself. */
interface FramePoint extends Point {
  k: number
  d: Detection
}

interface Fit {
  x0: number
  vx: number
  y0: number
  vy: number
  a: number
  j: number
}

/** Detections a flight needs before its own gravity is fitted rather than assumed. */
const FREE_GRAVITY_POINTS = 8
/** Detections, and seconds, a flight needs before the change of its gravity is fitted too. */
const CUBIC_POINTS = 20
const CUBIC_SEC = 0.6
/** The stretch a flight is first recognised on, seconds, and the fewest detections in it. */
const SEED_SEC = 0.12
const SEED_POINTS = 5
/**
 * A ball unseen for longer than this, seconds, is in a hand: the flight
 * ends there. Or for more than two frames, where they come slower.
 */
const HIDDEN_SEC = 0.05
const HIDDEN_FRAMES = 2.2
/**
 * Unless it shows up again on the same parabola within this long, seconds:
 * then it only passed a background of its own colour, or another ball.
 */
const BRIDGE_SEC = 0.35
/** Gravity a stretch may show, relative to the expected one, and still be free fall. */
const GRAVITY_RANGE = [0.5, 1.7]

function line(points: Point[], t0: number): [number, number] {
  const [x0, vx] = leastSquares(
    points.map((p) => [1, p.t - t0]),
    points.map((p) => p.x),
  )
  return [x0, vx]
}

function quadratic(points: Point[], t0: number): Fit {
  const [x0, vx] = line(points, t0)
  const [y0, vy, a] = leastSquares(
    points.map((p) => [1, p.t - t0, (p.t - t0) ** 2 / 2]),
    points.map((p) => p.y),
  )
  return { x0, vx, y0, vy, a, j: 0 }
}

function cubic(points: Point[], t0: number): Fit {
  const [x0, vx] = line(points, t0)
  const [y0, vy, a, j] = leastSquares(
    points.map((p) => [1, p.t - t0, (p.t - t0) ** 2 / 2, (p.t - t0) ** 3 / 6]),
    points.map((p) => p.y),
  )
  return { x0, vx, y0, vy, a, j }
}

/**
 * The path of a flight through its detections. A short one is a parabola
 * with the expected gravity; with more points its own gravity is fitted,
 * and with a long flight also how that gravity changes along it.
 *
 * The last is not in the paper, which assumes a level camera. A phone on
 * the ground looking up at high throws sees the top of an arc from further
 * away than the bottom, so the ball seems to fall slower up there: on such
 * a clip a 1.2 s flight drifts 12 pixels off the best parabola, smoothly,
 * while a cubic follows it to a pixel. Air drag bends the path the same
 * way, less.
 */
function fit(points: Point[], t0: number, gravityPx: number): Fit {
  const plausible = (a: number) =>
    a > FLIGHT_GRAVITY[0] * gravityPx && a < FLIGHT_GRAVITY[1] * gravityPx
  const span = points[points.length - 1].t - points[0].t
  const mid = (points[0].t + points[points.length - 1].t) / 2 - t0
  if (points.length >= CUBIC_POINTS && span >= CUBIC_SEC) {
    const free = cubic(points, t0)
    if (plausible(free.a + free.j * mid) && Math.abs(free.j * span) < 0.5 * gravityPx) return free
  }
  if (points.length >= FREE_GRAVITY_POINTS) {
    const free = quadratic(points, t0)
    if (plausible(free.a)) return free
  }
  const [x0, vx] = line(points, t0)
  const [y0, vy] = leastSquares(
    points.map((p) => [1, p.t - t0]),
    points.map((p) => p.y - (gravityPx * (p.t - t0) ** 2) / 2),
  )
  return { x0, vx, y0, vy, a: gravityPx, j: 0 }
}

const heightAt = (f: Fit, tau: number): number =>
  f.y0 + f.vy * tau + (f.a * tau * tau) / 2 + (f.j * tau ** 3) / 6

function distance(f: Fit, t0: number, p: Point): number {
  const tau = p.t - t0
  return Math.hypot(f.x0 + f.vx * tau - p.x, heightAt(f, tau) - p.y)
}

/** When a path is at its top, relative to its origin: where its vertical speed is zero. */
function topOf(f: Fit): number {
  if (Math.abs(f.j) < 1e-9) return -f.vy / f.a
  const root = f.a * f.a - 2 * f.j * f.vy
  return root < 0 ? -f.vy / f.a : (-f.a + Math.sqrt(root)) / f.j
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
        if (d) points.push({ t: samples[k].t, x: d.x, y: d.y })
      }
      if (points.length < 5) continue
      const f = quadratic(points, points[0].t)
      const sum = points.reduce((s, p) => s + distance(f, points[0].t, p) ** 2, 0)
      // Ten coordinates less five fitted parameters.
      misfits.push(Math.sqrt(sum / 5))
    }
  }
  if (misfits.length === 0) return undefined
  // The lower quarter, not the middle: where the body is full of blobs most
  // tracks follow none of them for long, and their jitter is not the
  // detector's.
  misfits.sort((a, b) => a - b)
  return misfits[misfits.length >> 2]
}

/**
 * How far a detection may sit from a parabola and still be on it. The
 * detector's jitter sets it, but a blob's centre also shifts by a good part
 * of its radius when the ball smears, passes another or loses an edge to a
 * background of its own colour.
 */
export const flightTolerance = (options: FlightOptions): number =>
  Math.max(3.5 * options.noisePx * Math.SQRT2, 0.75 * (options.radiusPx ?? 0), 1)

/**
 * Every flight in a clip, each a parabola through its raw detections. This
 * is the non-causal step that gives the precision: a least squares fit over
 * a whole flight is the best smoother of free fall there is, with sub-pixel
 * apex heights.
 *
 * A flight is found where a short run of one track's detections falls the
 * way gravity says. From there it is followed through the frames, taking
 * from each whichever detection lies on the parabola, whatever track that
 * detection was given to. So two balls that cross and swap tracks, or a
 * ball that goes unseen for a moment in front of a background of its own
 * colour, still make one flight each: nothing else comes down the very
 * path a ball went up on. The flight is then bounded where its track
 * leaves the parabola: that is the throw and the catch.
 *
 * The paper reads throws off the filter's in-hand probability. That works
 * with a hand that jerks the ball about; a smooth, low pattern keeps the
 * filter airborne through the hand, while the path still leaves the
 * parabola, so the parabola decides here.
 */
export function fitFlights(
  tracks: Track[],
  frames: DetectionFrame[],
  options: FlightOptions,
): RawFlight[] {
  const { gravityPx } = options
  const tolerance = flightTolerance(options)
  const gaps = frames.slice(1).map((f, k) => f.t - frames[k].t)
  const hiddenSec = Math.max(HIDDEN_SEC, HIDDEN_FRAMES * (gaps.length > 0 ? median(gaps) : 0))
  const frameAt = new Map(frames.map((f, k) => [f.t, k]))
  const owner = new Map<Detection, { track: Track; i: number }>()
  for (const track of tracks) {
    track.samples.forEach((s, i) => {
      if (s.detection) owner.set(s.detection, { track, i })
    })
  }
  const used = new Set<Detection>()

  /** The detection of frame k on the parabola, if one is. */
  const on = (k: number, f: Fit, t0: number, slack = 0): FramePoint | undefined => {
    const frame = frames[k]
    if (!frame) return undefined
    let best: FramePoint | undefined
    let bestR = tolerance + slack
    for (const d of frame.detections) {
      if (used.has(d)) continue
      const p = { k, d, t: frame.t, x: d.x, y: d.y }
      const r = distance(f, t0, p)
      if (r <= bestR) {
        bestR = r
        best = p
      }
    }
    return best
  }

  /** The run of a track's detections a flight could start from at sample i, if there is one. */
  const seedAt = (track: Track, i: number): FramePoint[] | undefined => {
    const { samples } = track
    const points: FramePoint[] = []
    let lastT = samples[i].t
    for (let s = i; s < samples.length; s++) {
      const d = samples[s].detection
      if (!d) {
        if (samples[s].t - lastT > hiddenSec) return undefined
        continue
      }
      if (used.has(d)) return undefined
      points.push({ k: frameAt.get(samples[s].t)!, d, t: samples[s].t, x: d.x, y: d.y })
      lastT = samples[s].t
      if (lastT - points[0].t >= SEED_SEC && points.length >= SEED_POINTS) break
    }
    if (points.length < SEED_POINTS || lastT - points[0].t < SEED_SEC) return undefined
    const f = quadratic(points, points[0].t)
    if (f.a < GRAVITY_RANGE[0] * gravityPx || f.a > GRAVITY_RANGE[1] * gravityPx) return undefined
    return points.every((p) => distance(f, points[0].t, p) <= tolerance) ? points : undefined
  }

  /**
   * Walks from a flight's edge outwards, along the track that has the ball
   * there, to where it leaves the parabola. Once it has, the distance from
   * the parabola grows with the square of the time since (the hand adds a
   * roughly constant acceleration), so two detections off the parabola say
   * when it left, to better than a frame.
   */
  const boundary = (f: Fit, t0: number, from: FramePoint, step: -1 | 1) => {
    const own = owner.get(from.d)
    // Not on a track: where it was last seen is all there is to say.
    if (!own) return { t: from.t, track: undefined, seen: false }
    const { samples } = own.track
    const point = (i: number): Point | undefined => {
      const d = samples[i]?.detection
      return d ? { t: samples[i].t, x: d.x, y: d.y } : undefined
    }
    let inlier: Point = from
    let inlierI = own.i
    for (let i = own.i + step; i >= 0 && i < samples.length; i += step) {
      const p = point(i)
      if (!p) {
        if (Math.abs(samples[i].t - inlier.t) > HIDDEN_SEC) {
          return { t: (inlier.t + samples[inlierI + step].t) / 2, track: own.track, seen: true }
        }
        continue
      }
      const r1 = distance(f, t0, p)
      if (r1 <= tolerance) {
        inlier = p
        inlierI = i
        continue
      }
      const beyond = point(i + step)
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
      return { t, track: own.track, seen: true }
    }
    // The track begins or ends mid flight.
    return { t: inlier.t, track: own.track, seen: false }
  }

  const flights: Piece[] = []
  for (const track of tracks) {
    for (let i = 0; i < track.samples.length; i++) {
      let points = seedAt(track, i)
      if (!points) continue
      const t0 = points[0].t
      let f = fit(points, t0, gravityPx)
      for (const step of [-1, 1] as const) {
        let edge = step < 0 ? points[0] : points[points.length - 1]
        for (let k = edge.k + step; k >= 0 && k < frames.length; k += step) {
          if (Math.abs(frames[k].t - edge.t) > BRIDGE_SEC) break
          // The further the parabola is extrapolated, the less exactly it holds.
          const slack = 0.03 * gravityPx * Math.abs(frames[k].t - edge.t)
          const next = on(k, f, t0, slack)
          if (!next) continue
          // After a stretch unseen, one detection near the parabola could be
          // anything; two in a row are the ball.
          if (Math.abs(next.t - edge.t) > HIDDEN_SEC && !on(k + step, f, t0, slack)) continue
          points = step < 0 ? [next, ...points] : [...points, next]
          edge = next
          f = fit(points, t0, gravityPx)
        }
      }
      // The outermost points may already feel the hand: fit without them,
      // then find where the path leaves that parabola.
      const trim = Math.min(2, Math.max(0, (points.length - 6) >> 1))
      const core = points.slice(trim, points.length - trim)
      f = fit(core, t0, gravityPx)
      const kept = points.filter((p) => distance(f, t0, p) <= tolerance)
      if (kept.length < SEED_POINTS) continue
      for (const p of kept) used.add(p.d)
      const start = boundary(f, t0, kept[0], -1)
      const end = boundary(f, t0, kept[kept.length - 1], 1)
      const tThrow = start.t
      const tCatch = end.t
      if (tCatch - tThrow < options.minFlightSec) continue
      const ends = [tThrow, tCatch].map((t) => heightAt(f, t - t0))
      const tTop = t0 + topOf(f)
      const highest = tTop > tThrow && tTop < tCatch ? heightAt(f, tTop - t0) : Math.min(...ends)
      if (Math.max(...ends) - highest < (options.minSpanM * gravityPx) / G) continue

      flights.push({
        ...describe(kept, tThrow, tCatch, gravityPx),
        track: (end.track ?? track).id,
        trackAtThrow: (start.track ?? track).id,
        throwSeen: start.seen,
        catchSeen: end.seen,
        seen: kept,
      })
    }
  }
  const whole = withoutShadows(
    joinPieces(flights, gravityPx, JOIN_SLACK * Math.max(tolerance, 0.75 * (options.ballPx ?? 0))),
    (SHADOW_M * gravityPx) / G,
  )
  return absorbFragments(
    whole,
    Math.max(4 * tolerance, 3 * (options.radiusPx ?? 0)),
    (FALL_REACH_M * gravityPx) / G,
  )
    .filter((flight) => fallsLikeABall(flight.seen, gravityPx))
    .map(withoutDetections)
}

/** A piece as the flight it ends up as, without the detections it was fitted to. */
function withoutDetections(piece: Piece): RawFlight {
  const flight: RawFlight & { seen?: Point[] } = { ...piece }
  delete flight.seen
  return flight
}

/** A flight with the detections it was fitted to, while pieces are still being put together. */
type Piece = RawFlight & { seen: Point[] }

/** The path through a flight's detections, and what is read off it. */
function describe(
  seen: Point[],
  tThrow: number,
  tCatch: number,
  gravityPx: number,
): Pick<
  RawFlight,
  | 'tThrow'
  | 'tCatch'
  | 'x0'
  | 'vx'
  | 'y0'
  | 'vy'
  | 'a'
  | 'j'
  | 'fitted'
  | 'apex'
  | 'heightM'
  | 'points'
  | 'tLastSeen'
  | 'rms'
> {
  const final = fit(seen, tThrow, gravityPx)
  const tauApex = Math.min(Math.max(topOf(final), 0), tCatch - tThrow)
  const rise = Math.max(0, final.y0 - heightAt(final, tauApex))
  // Gravity half way up scales the rise: it is what the ball shows on average.
  const gravity = final.a + (final.j * (tCatch - tThrow)) / 2
  return {
    tThrow,
    tCatch,
    ...final,
    fitted: final.a !== gravityPx || final.j !== 0,
    apex: {
      t: tThrow + tauApex,
      x: final.x0 + final.vx * tauApex,
      y: heightAt(final, tauApex),
    },
    heightM: (rise * G) / gravity,
    points: seen.length,
    tLastSeen: seen[seen.length - 1].t,
    rms: Math.sqrt(seen.reduce((sum, p) => sum + distance(final, tThrow, p) ** 2, 0) / seen.length),
  }
}

/** Gravity a whole flight may show, relative to the clip's: narrower than what a stretch may. */
const FLIGHT_GRAVITY = [0.75, 1.3]

/**
 * Whether what was seen of a flight fell the way a ball does. A hand moves
 * a ball smoothly too, and for a moment as if it fell; what gives it away
 * is how hard. So the detections' own gravity has to be the clip's, unless
 * they are too few or too close together in time to show one: then the
 * difference is within what their scatter allows, and says nothing.
 */
function fallsLikeABall(seen: Point[], gravityPx: number): boolean {
  if (seen.length < FREE_GRAVITY_POINTS) return true
  const t0 = seen[0].t
  const free = quadratic(seen, t0)
  if (free.a > FLIGHT_GRAVITY[0] * gravityPx && free.a < FLIGHT_GRAVITY[1] * gravityPx) return true
  const scatter = Math.sqrt(
    seen.reduce((sum, p) => sum + distance(free, t0, p) ** 2, 0) / seen.length,
  )
  // How well evenly spread detections pin down an acceleration.
  const span = seen[seen.length - 1].t - t0
  const unsure = (2 * Math.max(scatter, 0.5) * Math.sqrt(180 / seen.length)) / (span * span)
  return Math.abs(free.a - gravityPx) <= 3 * unsure
}

/** How long a ball may go unseen in mid air and its two pieces still be one flight, seconds. */
const UNSEEN_SEC = 1
/** How much further from a path through two pieces their detections may lie than from a piece's own. */
const JOIN_SLACK = 1.5
/** The share of the two pieces' detections that has to lie on the one path. */
const JOIN_SHARE = 0.9
/** Gravity the one path may show, relative to the expected one. */
const JOIN_GRAVITY = [0.85, 1.2]

/**
 * Puts the pieces of one flight together. A ball is lost in mid air more
 * often than not on some clips: at the top of its arc against a bright
 * ceiling, behind another ball, where the picture ends. Its way up and its
 * way down then come out as two flights, the first with a catch in mid air
 * and the second with no throw. One parabola through the detections of
 * both says whether they are one: two balls are not on one path for long.
 * Following the first piece's own parabola on does not, as a few
 * detections of the way up say little about where the ball comes down a
 * second later.
 *
 * The pairs that fit best are joined first, so that of two pieces that
 * could carry a flight on the nearer one does.
 */
function joinPieces(pieces: Piece[], gravityPx: number, tolerance: number): Piece[] {
  const out = [...pieces]
  /** What joining a and b leaves off the one path, or undefined when they are not one flight. */
  const misfit = (a: Piece, b: Piece): { rms: number; whole: Piece } | undefined => {
    const [early, late] = a.seen[0].t <= b.seen[0].t ? [a, b] : [b, a]
    if (late.seen[0].t - early.tLastSeen > UNSEEN_SEC) return undefined
    const seen = [...early.seen, ...late.seen].sort((p, q) => p.t - q.t)
    const tThrow = Math.min(early.tThrow, late.tThrow)
    const tCatch = Math.max(early.tCatch, late.tCatch)
    const path = describe(seen, tThrow, tCatch, gravityPx)
    const gravity = path.a + (path.j * (tCatch - tThrow)) / 2
    if (gravity < JOIN_GRAVITY[0] * gravityPx || gravity > JOIN_GRAVITY[1] * gravityPx) {
      return undefined
    }
    const on = seen.filter((p) => distance(path, tThrow, p) <= tolerance).length
    if (on < JOIN_SHARE * seen.length) return undefined
    const first = early.tThrow <= late.tThrow ? early : late
    const last = late.tCatch >= early.tCatch ? late : early
    return {
      rms: path.rms,
      whole: {
        ...path,
        throwSeen: first.throwSeen,
        trackAtThrow: first.trackAtThrow,
        catchSeen: last.catchSeen,
        track: last.track,
        seen,
      },
    }
  }
  // Each pair is fitted once: joining two pieces makes a new one, the rest stay as they were.
  const fitted = new Map<Piece, Map<Piece, ReturnType<typeof misfit>>>()
  const joinedAs = (a: Piece, b: Piece) => {
    let row = fitted.get(a)
    if (!row) fitted.set(a, (row = new Map()))
    if (!row.has(b)) row.set(b, misfit(a, b))
    return row.get(b)
  }
  for (;;) {
    let best: { i: number; j: number; rms: number; whole: Piece } | undefined
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const joined = joinedAs(out[i], out[j])
        if (joined && (!best || joined.rms < best.rms)) best = { i, j, ...joined }
      }
    }
    if (!best) return out
    out[best.i] = best.whole
    out.splice(best.j, 1)
  }
}

/** Two flights that stay nearer each other than this, metres, are one ball seen twice. */
const SHADOW_M = 0.15
/** With at least this share of the lesser one's detections. */
const SHADOW_SHARE = 0.8

/**
 * Drops the lesser of two flights that go side by side. Some balls give
 * two blobs in every frame, a lit half and a dark one, a ball and its
 * reflection in a window, and each makes a flight of its own, a ball's
 * width from the other all the way. Two balls in a pattern cross, or
 * follow each other on one path a beat apart; they do not fly together.
 */
function withoutShadows(pieces: Piece[], nearPx: number): Piece[] {
  const dropped = new Set<Piece>()
  const byPoints = [...pieces].sort((a, b) => b.points - a.points)
  byPoints.forEach((main, i) => {
    if (dropped.has(main)) return
    for (const other of byPoints.slice(i + 1)) {
      if (dropped.has(other)) continue
      // Where the lesser one was seen, not where its path is taken on to:
      // a path through a few detections is soon far from the ball.
      const near = other.seen.filter((p) => {
        if (p.t < main.tThrow || p.t > main.tCatch) return false
        const q = flightAt(main, p.t)
        return Math.hypot(p.x - q.x, p.y - q.y) <= nearPx
      }).length
      const together = near >= SHADOW_SHARE * other.seen.length
      if (together) dropped.add(other)
    }
  })
  return pieces.filter((piece) => !dropped.has(piece))
}

/** How far apart in time two pieces that agree where the ball is may be, seconds. */
const SAME_BALL_SEC = 0.5
/** A piece shorter than this, seconds, next to a longer flight is that flight's end. */
const FRAGMENT_SEC = 0.45
/** How far apart in time the flight and its piece may meet, seconds. */
const JOIN_SEC = 0.06
/** A flight that rises less than this, metres, from where it starts only falls. */
const NO_RISE_M = 0.1
/**
 * How far, metres, and how long after the flight before it, seconds, a
 * piece that only falls may start and still be that flight's end.
 */
const FALL_REACH_M = 0.35
const FALL_SEC = 0.25

/** The same path, told from an earlier (or later) throw. */
function from<T extends RawFlight>(flight: T, tThrow: number): T {
  const d = tThrow - flight.tThrow
  const y0 = flight.y0 + flight.vy * d + (flight.a * d * d) / 2 + (flight.j * d ** 3) / 6
  const rise = flight.y0 - flight.apex.y
  return {
    ...flight,
    tThrow,
    x0: flight.x0 + flight.vx * d,
    y0,
    vy: flight.vy + flight.a * d + (flight.j * d * d) / 2,
    a: flight.a + flight.j * d,
    heightM: rise > 0 ? (flight.heightM * (y0 - flight.apex.y)) / rise : flight.heightM,
  }
}

/**
 * Gives a flight back the short pieces cut off its ends. In front of the
 * juggler's face and hands a ball's blob runs into skin and sleeve, and its
 * centre is pulled a good part of a ball's width off the path: too far to
 * count as on the parabola, so the last stretch before the catch (or the
 * first after the throw) comes out as a flight of its own. The ball is
 * still in free fall there. The flight takes over the piece's throw or
 * catch; its path stays the one fitted to the clean stretch.
 */
function absorbFragments(flights: Piece[], reach: number, fallReach: number): Piece[] {
  const out = [...flights].sort((a, b) => a.tThrow - b.tThrow)
  const length = (f: RawFlight) => f.tCatch - f.tThrow
  const meet = (a: RawFlight, b: RawFlight, t: number) => {
    const p = flightAt(a, t)
    const q = flightAt(b, t)
    return Math.hypot(p.x - q.x, p.y - q.y) <= reach
  }
  // What is left of pieces on one parabola after joinPieces: a ball
  // followed by two tracks at once, or a piece whose blobs sit too far off
  // the path to fit it well. At any one moment two balls are in two places,
  // so pieces that agree where they are, at the times of the lesser one,
  // are one ball.
  for (let changed = true; changed;) {
    changed = false
    for (let i = 0; i < out.length && !changed; i++) {
      for (let j = i + 1; j < out.length && !changed; j++) {
        const [early, late] = [out[i], out[j]]
        if (late.tThrow - early.tCatch > SAME_BALL_SEC) continue
        const [main, other] = early.points >= late.points ? [early, late] : [late, early]
        const times = [other.tThrow, (other.tThrow + other.tCatch) / 2, other.tCatch]
        if (!times.every((t) => meet(main, other, t))) continue
        const ends = late.tCatch >= early.tCatch ? late : early
        const whole: Piece = {
          ...(main === early ? early : from(late, early.tThrow)),
          throwSeen: early.throwSeen,
          trackAtThrow: early.trackAtThrow,
          tCatch: ends.tCatch,
          catchSeen: ends.catchSeen,
          track: ends.track,
          tLastSeen: Math.max(early.tLastSeen, late.tLastSeen),
          points: early.points + late.points,
          seen: [...early.seen, ...late.seen].sort((p, q) => p.t - q.t),
        }
        out[i] = whole
        out.splice(j, 1)
        changed = true
      }
    }
  }
  for (let changed = true; changed;) {
    changed = false
    for (let i = 0; i < out.length && !changed; i++) {
      const piece = out[i]
      if (length(piece) > FRAGMENT_SEC) continue
      for (let j = 0; j < out.length; j++) {
        const whole = out[j]
        if (j === i || length(whole) <= length(piece)) continue
        if (Math.abs(piece.tThrow - whole.tCatch) <= JOIN_SEC && meet(whole, piece, piece.tThrow)) {
          out[j] = {
            ...whole,
            tCatch: piece.tCatch,
            catchSeen: piece.catchSeen,
            track: piece.track,
          }
        } else if (
          Math.abs(piece.tCatch - whole.tThrow) <= JOIN_SEC &&
          meet(whole, piece, piece.tCatch)
        ) {
          // The same path, written from the earlier throw.
          const d = piece.tThrow - whole.tThrow
          const y0 = whole.y0 + whole.vy * d + (whole.a * d * d) / 2 + (whole.j * d ** 3) / 6
          const rise = whole.y0 - whole.apex.y
          out[j] = {
            ...whole,
            tThrow: piece.tThrow,
            throwSeen: piece.throwSeen,
            trackAtThrow: piece.trackAtThrow,
            x0: whole.x0 + whole.vx * d,
            y0,
            vy: whole.vy + whole.a * d + (whole.j * d * d) / 2,
            a: whole.a + whole.j * d,
            heightM: rise > 0 ? (whole.heightM * (y0 - whole.apex.y)) / rise : whole.heightM,
          }
        } else {
          continue
        }
        out.splice(i, 1)
        changed = true
        break
      }
    }
  }
  // Nobody throws a ball downwards. A piece that only falls is the end of
  // the flight that stopped just before and near it, however badly the two
  // meet; with no such flight it is a ball first seen in mid air, and not a
  // throw either.
  for (let i = out.length - 1; i >= 0; i--) {
    const piece = out[i]
    if (piece.heightM > NO_RISE_M) continue
    const start = flightAt(piece, piece.tThrow)
    let best = -1
    for (let j = 0; j < out.length; j++) {
      const whole = out[j]
      const gap = piece.tThrow - whole.tCatch
      if (j === i || whole.tThrow >= piece.tThrow || gap < -FALL_SEC || gap > FALL_SEC) continue
      // A piece that begins while the flight is still followed (it is
      // traced back along its own parabola, which near the top is the
      // flight's too) is its end only if it begins on the flight's path.
      if (gap < -JOIN_SEC && !meet(whole, piece, piece.tThrow)) continue
      const end = flightAt(whole, whole.tCatch)
      if (Math.hypot(end.x - start.x, end.y - start.y) > fallReach) continue
      if (best < 0 || Math.abs(gap) < Math.abs(piece.tThrow - out[best].tCatch)) best = j
    }
    if (best < 0) {
      out[i] = { ...piece, throwSeen: false }
      continue
    }
    out[best] = {
      ...out[best],
      tCatch: piece.tCatch,
      catchSeen: piece.catchSeen,
      track: piece.track,
    }
    out.splice(i, 1)
  }
  return out
}

/** Where a flight's ball is at time t, by its fitted parabola. */
export function flightAt(
  flight: Pick<Flight, 'tThrow' | 'x0' | 'y0' | 'vx' | 'vy' | 'a' | 'j'>,
  t: number,
): { x: number; y: number } {
  const tau = t - flight.tThrow
  return { x: flight.x0 + flight.vx * tau, y: heightAt(flight, tau) }
}
