import { blendPose, gripAt, NEUTRAL_POSE, type HandPose } from './pose'
import type { CarrySeg, FlightSeg, Segment, Vec3 } from './types'

export const G = 980 // cm/s²

/** Analytic velocity (cm/s) of a ballistic flight at its start or end. */
export function flightVel(seg: FlightSeg, at: 'start' | 'end', beatDur: number): Vec3 {
  const T = (seg.t1 - seg.t0) * beatDur
  const [x0, y0, z0] = seg.p0
  const [x1, y1, z1] = seg.p1
  const vz = (z1 - z0) / T + ((at === 'start' ? 1 : -1) * (G * T)) / 2
  // the bow's slope is 4 / T at the start and -4 / T at the end
  const lean = ((at === 'start' ? 1 : -1) * 4) / T
  const [bx, by, bz] = seg.bow ?? [0, 0, 0]
  return [(x1 - x0) / T + bx * lean, (y1 - y0) / T + by * lean, vz + bz * lean]
}

// passist's arm-reach damping (src/lib/animation.mjs ~414):
// applied to velocity-scaled Bezier control offsets so extreme tempo/dwell
// combinations bend the tangent instead of flinging the hand past arm's
// length. maxDist = (1.7 + 1.0 - 0.4) hu * 21 cm/hu.
export const MAX_TANGENT_OFFSET_CM = 48.3

// Chord-aware handle ceiling. passist damps to arm reach alone, on a single
// long catch->throw span. Our carries are now single-span by default too (the
// clean scoop comes from the down-pulling velocity handles, passist-style),
// but a carry *may* carry interior `carryVia` points (factory drag, JL data,
// the editor); those shorten the end sub-segments, and a chord-agnostic
// ceiling would let a large low-tempo flight velocity grow an end handle ~2x
// its sub-chord -- a textbook Bezier overshoot showing up as an S-bump.
// The offset stays identity up to `knee` (an exact
// velocity match) then saturates C1-smoothly toward `ceiling`, both a multiple
// of the local chord. knee 0.85 sits just above the natural high-tempo scoop
// ratio (~0.79) so default scoops keep exact C1; ceiling 1.5 lets the scoop
// deepen with throw energy (a 7 dips ~10cm lower than a 3) while the lowered
// (shorter-leg) shoulder keeps even the deepest low-tempo scoop within arm
// reach. On a long chord `k*chord` exceeds arm reach so `min` with it recovers
// passist's reach-only damping.
export const CARRY_HANDLE_KNEE_FACTOR = 0.85
export const CARRY_HANDLE_CEIL_FACTOR = 1.5
const carryKnee = (chordCm: number) =>
  Math.min(MAX_TANGENT_OFFSET_CM / 2, CARRY_HANDLE_KNEE_FACTOR * chordCm)
const carryCeiling = (chordCm: number) =>
  Math.min(MAX_TANGENT_OFFSET_CM, CARRY_HANDLE_CEIL_FACTOR * chordCm)

/**
 * The least a handle of a carry with no point between its catch and throw
 * may reach (cm), however close the two are: the hand goes on a little the
 * way the prop arrived and winds up the way it leaves, so a catch and a
 * throw at one place (Juggling Lab's tables write many so) dip instead of
 * standing still. A carry through via points keeps the chord-aware ceiling,
 * whose short sub-chords would overshoot (ADR 0015, the paths no rule sets).
 */
export const CARRY_MIN_HANDLE_CM = 10

/**
 * How much of the prop's speed an empty hand keeps as it leaves a throw and
 * comes into a catch: a follow-through and a reach, not the prop's flight,
 * so the arms do not swing across each other after crossing throws.
 */
export const EMPTY_HAND_MOMENTUM = 0.5

/** The empty hand's time (beats) from which it keeps all of EMPTY_HAND_MOMENTUM; less, it keeps that share of it. */
export const EMPTY_HAND_FULL_BEATS = 0.5
// C1 soft-saturation: identity for len<=knee, then knee + (ceiling-knee)*(1 -
// e^-r) with r=(len-knee)/(ceiling-knee) -- value=knee and slope=1 at len=knee,
// asymptotes to ceiling. Handles get bent (and lose the exact velocity match)
// exactly when len>knee, which is the condition checkCarryVelocityMatch skips.
const softClamp = (len: number, knee: number, ceiling: number): number => {
  if (len <= knee || ceiling <= knee) return Math.min(len, ceiling)
  return knee + (ceiling - knee) * (1 - Math.exp(-(len - knee) / (ceiling - knee)))
}

/** Centripetal knot values for a chain of points: each step the square root of its length. */
function centripetalKnots(pts: Vec3[]): number[] {
  const knots = [0]
  for (let i = 1; i < pts.length; i++) {
    knots.push(knots[i - 1] + Math.max(Math.sqrt(dist3(pts[i], pts[i - 1])), 1e-6))
  }
  return knots
}

/**
 * The knots of a chain timed by `times` (one per point, rising), or
 * centripetal ones where there are none or they do not fit.
 */
function knotsOf(pts: Vec3[], times?: number[]): number[] {
  const fits =
    times?.length === pts.length && times.every((t, i) => i === 0 || t > times[i - 1] + 1e-6)
  return fits ? times! : centripetalKnots(pts)
}

// centripetal Catmull–Rom (Barry–Goldman), chain parameter u ∈ [0,1], or
// timed by `times` (one per point, see CarrySeg's)
export function crEval(pts: Vec3[], u: number, times?: number[]): Vec3 {
  if (pts.length === 1) return pts[0]
  if (pts.length === 2) return lerp3(pts[0], pts[1], u)
  const P = [pts[0], ...pts, pts[pts.length - 1]]
  // The end points are doubled, each a hair from its twin, so timing the
  // points as their spacing does (viaTimes) draws the centripetal curve.
  const inner = knotsOf(pts, times)
  const knots = [inner[0] - 1e-6, ...inner, inner[inner.length - 1] + 1e-6]
  const tA = knots[1]
  const tB = knots[knots.length - 2]
  const t = tA + u * (tB - tA)
  let i = 1
  while (i < knots.length - 3 && t > knots[i + 1]) i++
  const [t0, t1, t2, t3] = [knots[i - 1], knots[i], knots[i + 1], knots[i + 2]]
  const [P0, P1, P2, P3] = [P[i - 1], P[i], P[i + 1], P[i + 2]]
  const A1 = lerp3(P0, P1, (t - t0) / (t1 - t0))
  const A2 = lerp3(P1, P2, (t - t1) / (t2 - t1))
  const A3 = lerp3(P2, P3, (t - t2) / (t3 - t2))
  const B1 = lerp3(A1, A2, (t - t0) / (t2 - t0))
  const B2 = lerp3(A2, A3, (t - t1) / (t3 - t1))
  return lerp3(B1, B2, (t - t1) / (t2 - t1))
}

export const lerp3 = (a: Vec3, b: Vec3, u: number): Vec3 => [
  a[0] + (b[0] - a[0]) * u,
  a[1] + (b[1] - a[1]) * u,
  a[2] + (b[2] - a[2]) * u,
]

const scale3 = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s]
const add3 = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub3 = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]

/**
 * Velocity-matched carry: cubic Hermite spline through the control points
 * (centripetal knot spacing, like crEval) whose end tangents are the
 * adjacent flights' analytic velocities, giving C1 flight->carry->flight
 * joins. Prior art: gunswap's Bezier chain wants control offsets of
 * v * dt/3 (the 0.01/0.015 constants it ships don't match that);
 * passist damps those offsets to stay within arm's reach. The tangents at
 * the points between are solved together (leastAccelTangents), as Juggling
 * Lab's hand splines are, so the speed changes smoothly through them.
 */
const dist3 = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

// Bezier form so the chord-aware damping applies to the literal control offsets.
const clampOffset = (off: Vec3, knee: number, ceiling: number): Vec3 => {
  const len = Math.hypot(off[0], off[1], off[2])
  if (len < 1e-9) return off
  return scale3(off, softClamp(len, knee, ceiling) / len)
}

/** One cubic-Bezier span of a carry: endpoints, damped and raw control points. */
export interface CarryHandle {
  p0: Vec3
  p3: Vec3
  /** Damped control points as rendered (reach-clamped tangent offsets). */
  c0: Vec3
  c1: Vec3
  /** Undamped control points (p ± tangent·dt/3 before clampOffset). */
  c0Raw: Vec3
  c1Raw: Vec3
  chordCm: number
  handleInCm: number
  handleOutCm: number
  rawInCm: number
  rawOutCm: number
  /** True when the chord-aware ceiling bent this handle (so C1 is no longer exact). */
  dampedIn: boolean
  dampedOut: boolean
}

/**
 * Bezier spans + centripetal knots for a carry, shared by carryEval and
 * carryDebug so what the overlay draws is exactly what the sampler evaluates.
 */
interface CarrySpans {
  handles: CarryHandle[]
  knots: number[]
  span: number
}

// A carry's spans depend only on the carry and the tempo, and are sampled
// every frame for every prop and hand (and again for the traces), so they
// are kept per segment until the tempo changes.
const spansCache = new WeakMap<CarrySeg, { beatDur: number; spans: CarrySpans }>()

function carryHandles(seg: CarrySeg, beatDur: number): CarrySpans {
  const cached = spansCache.get(seg)
  if (cached?.beatDur === beatDur) return cached.spans
  const spans = computeCarryHandles(seg, beatDur)
  spansCache.set(seg, { beatDur, spans })
  return spans
}

/**
 * The tangents at a chain's points, its ends' given (`v0`, `vn`), for which
 * the cubic Hermite through them, the knots its times, has the least
 * acceleration overall: the one whose acceleration is continuous at every
 * point between (a clamped cubic spline). Juggling Lab lays out its hand
 * paths this way (SplineCurve, MINIMIZE_RMSACCEL). At each point i between:
 *   v[i-1]/h[i-1] + 2 v[i] (1/h[i-1] + 1/h[i]) + v[i+1]/h[i]
 *     = 3 (x[i+1] - x[i]) / h[i]^2 + 3 (x[i] - x[i-1]) / h[i-1]^2
 * with h[i] the knot step from i to i + 1, solved as one tridiagonal system.
 */
export function leastAccelTangents(pts: Vec3[], knots: number[], v0: Vec3, vn: Vec3): Vec3[] {
  const n = pts.length - 1
  const out: Vec3[] = pts.map(() => [0, 0, 0])
  out[0] = v0
  out[n] = vn
  if (n < 2) return out
  const h = (i: number) => knots[i + 1] - knots[i]
  // rows 1..n-1: sub[i] v[i-1] + diag[i] v[i] + sup[i] v[i+1] = rhs[i]
  const diag: number[] = []
  const sub: number[] = []
  const sup: number[] = []
  const rhs: Vec3[] = []
  for (let i = 1; i < n; i++) {
    const [a, b] = [h(i - 1), h(i)]
    sub[i] = 1 / a
    sup[i] = 1 / b
    diag[i] = 2 / a + 2 / b
    rhs[i] = add3(
      scale3(sub3(pts[i + 1], pts[i]), 3 / (b * b)),
      scale3(sub3(pts[i], pts[i - 1]), 3 / (a * a)),
    )
  }
  // the known ends to the right-hand side
  rhs[1] = sub3(rhs[1], scale3(v0, sub[1]))
  rhs[n - 1] = sub3(rhs[n - 1], scale3(vn, sup[n - 1]))
  // Thomas algorithm: diagonally dominant, so no pivoting
  for (let i = 2; i < n; i++) {
    const m = sub[i] / diag[i - 1]
    diag[i] -= m * sup[i - 1]
    rhs[i] = sub3(rhs[i], scale3(rhs[i - 1], m))
  }
  out[n - 1] = scale3(rhs[n - 1], 1 / diag[n - 1])
  for (let i = n - 2; i >= 1; i--) {
    out[i] = scale3(sub3(rhs[i], scale3(out[i + 1], sup[i])), 1 / diag[i])
  }
  return out
}

function computeCarryHandles(seg: CarrySeg, beatDur: number): CarrySpans {
  const pts = seg.pts
  const knots = knotsOf(pts, seg.times)
  const span = knots[knots.length - 1]
  const durSec = (seg.t1 - seg.t0) * beatDur
  // dP/dtau tangents; end tangents convert cm/s -> knot parameter via
  // dtau/dt = span / durSec
  const tangents: Vec3[] = pts.map((_, i) => {
    if (i === 0 || i === pts.length - 1) {
      const flight = i === 0 ? seg.flightIn : seg.flightOut
      if (flight) {
        return scale3(flightVel(flight, i === 0 ? 'end' : 'start', beatDur), durSec / span)
      }
      // an empty hand: the flight it threw at the start, the one it catches at the end
      const own = i === 0 ? seg.thrownAtStart : seg.caughtAtEnd
      if (own) {
        const v = flightVel(own, i === 0 ? 'start' : 'end', beatDur)
        // a hand with hardly a moment between throw and catch has no time to follow through
        const room = Math.min(1, (seg.t1 - seg.t0) / EMPTY_HAND_FULL_BEATS)
        return scale3(v, (EMPTY_HAND_MOMENTUM * room * durSec) / span)
      }
      // boundary without a known flight: one-sided slope
      const j = i === 0 ? 0 : pts.length - 2
      return scale3(sub3(pts[j + 1], pts[j]), 1 / (knots[j + 1] - knots[j]))
    }
    return [0, 0, 0]
  })
  const inner = leastAccelTangents(pts, knots, tangents[0], tangents[pts.length - 1])
  for (let i = 1; i < pts.length - 1; i++) tangents[i] = inner[i]

  const handles: CarryHandle[] = []
  for (let i = 0; i < pts.length - 1; i++) {
    const dt = knots[i + 1] - knots[i]
    const p0 = pts[i]
    const p3 = pts[i + 1]
    const chordCm = dist3(p0, p3)
    const knee = carryKnee(chordCm)
    const ceiling =
      pts.length === 2
        ? Math.max(carryCeiling(chordCm), CARRY_MIN_HANDLE_CM)
        : carryCeiling(chordCm)
    const offIn = scale3(tangents[i], dt / 3)
    const offOut = scale3(tangents[i + 1], dt / 3)
    const c0 = add3(p0, clampOffset(offIn, knee, ceiling))
    const c1 = sub3(p3, clampOffset(offOut, knee, ceiling))
    const c0Raw = add3(p0, offIn)
    const c1Raw = sub3(p3, offOut)
    const rawInCm = dist3(p0, c0Raw)
    const rawOutCm = dist3(p3, c1Raw)
    handles.push({
      p0,
      p3,
      c0,
      c1,
      c0Raw,
      c1Raw,
      chordCm,
      handleInCm: dist3(p0, c0),
      handleOutCm: dist3(p3, c1),
      rawInCm,
      rawOutCm,
      dampedIn: rawInCm > knee + 1e-9,
      dampedOut: rawOutCm > knee + 1e-9,
    })
  }
  return { handles, knots, span }
}

function carryEval(seg: CarrySeg, u: number, beatDur: number): Vec3 {
  const pts = seg.pts
  if (pts.length === 1) return pts[0]
  const { handles, knots, span } = carryHandles(seg, beatDur)
  const tau = u * span
  let i = 0
  while (i < handles.length - 1 && tau > knots[i + 1]) i++
  const h = handles[i]
  const s = (tau - knots[i]) / (knots[i + 1] - knots[i])
  const a = lerp3(h.p0, h.c0, s)
  const b = lerp3(h.c0, h.c1, s)
  const c = lerp3(h.c1, h.p3, s)
  return lerp3(lerp3(a, b, s), lerp3(b, c, s), s)
}

/** Velocity vectors (cm/s) and Bezier control geometry of a carry, for debug overlays. */
export interface CarryDebug {
  handles: CarryHandle[]
  /** Analytic flight velocity at the catch (start), if the incoming flight is known. */
  catchVel?: Vec3
  /** Analytic flight velocity at the throw (end), if the outgoing flight is known. */
  throwVel?: Vec3
}

/**
 * Exposes the exact Bezier control polygon that carryEval samples, plus the
 * end velocity vectors, so a renderer can draw handles / control points /
 * velocity arrows. Only meaningful for velocity-matched carries (flightIn or
 * flightOut set); empty-hand carries sample via crEval, not this polygon.
 */
export function carryDebug(seg: CarrySeg, beatDur: number): CarryDebug {
  if (seg.pts.length < 2) return { handles: [] }
  const { handles } = carryHandles(seg, beatDur)
  return {
    handles,
    catchVel: seg.flightIn ? flightVel(seg.flightIn, 'end', beatDur) : undefined,
    throwVel: seg.flightOut ? flightVel(seg.flightOut, 'start', beatDur) : undefined,
  }
}

/** How far through `seg` beat `tB` is, from 0 at its start to 1 at its end. */
export const segmentU = (seg: Segment, tB: number) =>
  Math.min(1, Math.max(0, (tB - seg.t0) / (seg.t1 - seg.t0)))

export function sampleSeg(seg: Segment, tB: number, beatDur: number): Vec3 {
  const u = segmentU(seg, tB)
  if (seg.kind === 'carry') {
    // velocity-matched path only when buildSim attached the adjacent
    // flights; plain centripetal CR otherwise (empty-hand paths, edges)
    const p =
      seg.flightIn || seg.flightOut || seg.thrownAtStart || seg.caughtAtEnd
        ? carryEval(seg, u, beatDur)
        : crEval(seg.pts, u, seg.times)
    return seg.drift ? add3(p, scale3(seg.drift, seg.ease ? u * u * (3 - 2 * u) : u)) : p
  }
  const T = (seg.t1 - seg.t0) * beatDur
  const tau = u * T
  const [x0, y0, z0] = seg.p0
  const [x1, y1, z1] = seg.p1
  const hump = 4 * u * (1 - u)
  const [bx, by, bz] = seg.bow ?? [0, 0, 0]
  return [
    x0 + (x1 - x0) * u + bx * hump,
    y0 + (y1 - y0) * u + by * hump,
    z0 + ((z1 - z0) / T + (G * T) / 2) * tau - (G / 2) * tau * tau + bz * hump,
  ]
}

/**
 * The segment of a track (sorted by start) that beat `tB` falls in: the last
 * one starting at or before it, else the first. Undefined for an empty track.
 */
export function segmentAt(segs: Segment[], tB: number): Segment | undefined {
  let lo = 0
  let hi = segs.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (segs[mid].t0 <= tB) lo = mid
    else hi = mid - 1
  }
  return segs[lo]
}

/** A track's position at beat `tB`. buildSim gives every prop and hand at least one segment. */
export function sampleTrack(segs: Segment[], tB: number, beatDur: number): Vec3 {
  const seg = segmentAt(segs, tB)
  if (!seg) throw new Error('sampleTrack: a track with no segments')
  return sampleSeg(seg, tB, beatDur)
}

/** How far the hand's arm is over the other (to 1) or under it (to -1) at beat `tB`, given its segments. */
export function sampleArmLift(segs: Segment[], tB: number): number {
  const seg = segmentAt(segs, tB)
  if (!seg || seg.kind !== 'carry' || !seg.arm) return 0
  const u = segmentU(seg, tB)
  return seg.arm[0] + (seg.arm[1] - seg.arm[0]) * u * u * (3 - 2 * u)
}

/** The hand's pose at beat `tB`, given its segments. */
export function sampleHandPose(segs: Segment[], tB: number): HandPose {
  const seg = segmentAt(segs, tB)
  if (!seg || seg.kind !== 'carry' || !seg.pose) return NEUTRAL_POSE
  const u = segmentU(seg, tB)
  const pose = blendPose(seg.pose.from, seg.pose.to, u)
  return { ...pose, curl: Math.max(pose.curl, gripAt(seg.pose.grip, u)) }
}
