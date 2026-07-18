import type { CarrySeg, FlightSeg, Segment, Vec3 } from './types'

export const G = 980 // cm/s²

/** Analytic velocity (cm/s) of a ballistic flight at its start or end. */
export function flightVel(seg: FlightSeg, at: 'start' | 'end', beatDur: number): Vec3 {
  const T = (seg.t1 - seg.t0) * beatDur
  const [x0, y0, z0] = seg.p0
  const [x1, y1, z1] = seg.p1
  const vz = (z1 - z0) / T + ((at === 'start' ? 1 : -1) * (G * T)) / 2
  return [(x1 - x0) / T, (y1 - y0) / T, vz]
}

// passist's arm-reach damping (src/lib/animation.mjs ~414, docs/PRIOR_ART.md):
// identity below half the reach budget, then saturates C1-smoothly toward 1.
// Applied to velocity-scaled Bezier control offsets so extreme tempo/dwell
// combinations bend the tangent instead of flinging the hand past arm's
// length. maxDist = (1.7 + 1.0 - 0.4) hu * 21 cm/hu.
export const MAX_TANGENT_OFFSET_CM = 48.3
const damping = (x: number) => (x <= 0.5 ? x : 1 - Math.exp(Math.log(0.5) + 1 - 2 * x))

// centripetal Catmull–Rom (Barry–Goldman), chain parameter u ∈ [0,1]
export function crEval(pts: Vec3[], u: number): Vec3 {
  if (pts.length === 1) return pts[0]
  if (pts.length === 2) return lerp3(pts[0], pts[1], u)
  const P = [pts[0], ...pts, pts[pts.length - 1]]
  const knots = [0]
  for (let i = 1; i < P.length; i++) {
    const d = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2])
    knots.push(knots[i - 1] + Math.max(Math.sqrt(d), 1e-6))
  }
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
 * v * dt/3 (its shipped 0.01/0.015 constants are broken, docs/PRIOR_ART.md);
 * passist damps those offsets to stay within arm's reach. Interior tangents
 * are the standard non-uniform Catmull-Rom weighted average, so via points
 * keep behaving like crEval's.
 */
function carryEval(seg: CarrySeg, u: number, beatDur: number): Vec3 {
  const pts = seg.pts
  if (pts.length === 1) return pts[0]
  const knots = [0]
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(
      pts[i][0] - pts[i - 1][0],
      pts[i][1] - pts[i - 1][1],
      pts[i][2] - pts[i - 1][2],
    )
    knots.push(knots[i - 1] + Math.max(Math.sqrt(d), 1e-6))
  }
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
      // boundary without a known flight: one-sided slope
      const j = i === 0 ? 0 : pts.length - 2
      return scale3(sub3(pts[j + 1], pts[j]), 1 / (knots[j + 1] - knots[j]))
    }
    const dtPrev = knots[i] - knots[i - 1]
    const dtNext = knots[i + 1] - knots[i]
    const slopePrev = scale3(sub3(pts[i], pts[i - 1]), 1 / dtPrev)
    const slopeNext = scale3(sub3(pts[i + 1], pts[i]), 1 / dtNext)
    return add3(scale3(slopePrev, dtNext / (dtPrev + dtNext)), scale3(slopeNext, dtPrev / (dtPrev + dtNext)))
  })

  const tau = u * span
  let i = 0
  while (i < knots.length - 2 && tau > knots[i + 1]) i++
  const dt = knots[i + 1] - knots[i]
  const s = (tau - knots[i]) / dt
  // Bezier form so the reach damping applies to the literal control offsets
  const clampOffset = (off: Vec3): Vec3 => {
    const len = Math.hypot(off[0], off[1], off[2])
    if (len < 1e-9) return off
    const damped = damping(len / MAX_TANGENT_OFFSET_CM) * MAX_TANGENT_OFFSET_CM
    return scale3(off, damped / len)
  }
  const P0 = pts[i]
  const P3 = pts[i + 1]
  const C0 = add3(P0, clampOffset(scale3(tangents[i], dt / 3)))
  const C1 = sub3(P3, clampOffset(scale3(tangents[i + 1], dt / 3)))
  const a = lerp3(P0, C0, s)
  const b = lerp3(C0, C1, s)
  const c = lerp3(C1, P3, s)
  return lerp3(lerp3(a, b, s), lerp3(b, c, s), s)
}

export function sampleSeg(seg: Segment, tB: number, beatDur: number): Vec3 {
  const u = Math.min(1, Math.max(0, (tB - seg.t0) / (seg.t1 - seg.t0)))
  if (seg.kind === 'carry') {
    // velocity-matched path only when buildSim attached the adjacent
    // flights; plain centripetal CR otherwise (empty-hand paths, edges)
    if (seg.flightIn || seg.flightOut) return carryEval(seg, u, beatDur)
    return crEval(seg.pts, u)
  }
  const T = (seg.t1 - seg.t0) * beatDur
  const tau = u * T
  const [x0, y0, z0] = seg.p0
  const [x1, y1, z1] = seg.p1
  return [
    x0 + (x1 - x0) * u,
    y0 + (y1 - y0) * u,
    z0 + ((z1 - z0) / T + (G * T) / 2) * tau - (G / 2) * tau * tau,
  ]
}

export function sampleTrack(segs: Segment[], tB: number, beatDur: number): Vec3 {
  let lo = 0
  let hi = segs.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (segs[mid].t0 <= tB) lo = mid
    else hi = mid - 1
  }
  return sampleSeg(segs[lo], tB, beatDur)
}
