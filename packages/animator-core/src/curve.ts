import type { Segment, Vec3 } from './types'

export const G = 980 // cm/s²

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

export function sampleSeg(seg: Segment, tB: number, beatDur: number): Vec3 {
  const u = Math.min(1, Math.max(0, (tB - seg.t0) / (seg.t1 - seg.t0)))
  if (seg.kind === 'carry') return crEval(seg.pts, u)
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
