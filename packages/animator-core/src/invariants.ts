// Invariant checks for the animator engine.
// Each `check*` function returns a list of violations (empty = healthy) so
// tests can assert `toEqual([])` and get a readable failure message instead
// of a single boolean. Engine changes must keep this suite green (see
// packages/README.md).
import { BODY, reachOf } from './body'
import type { CarrySeg, ChoreoFn, Segment, Sim, Vec3 } from './types'
import { G, carryDebug, flightVel, sampleSeg, sampleTrack } from './curve'

export interface Violation {
  kind: string
  detail: string
  /** Where the problem is, for the checks that can say (reach, collision): a scene can mark it there. */
  pos?: Vec3
}

const dist = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** C0 continuity: consecutive segments on one track must share an endpoint. */
export function checkContinuity(segs: Segment[], label: string, eps = 1e-6): Violation[] {
  const violations: Violation[] = []
  for (let i = 0; i + 1 < segs.length; i++) {
    const a = segs[i]
    const b = segs[i + 1]
    const pa = a.kind === 'carry' ? a.pts[a.pts.length - 1] : a.p1
    const pb = b.kind === 'carry' ? b.pts[0] : b.p0
    const d = dist(pa, pb)
    if (d > eps) {
      violations.push({
        kind: 'continuity',
        detail: `${label}[${i}->${i + 1}] gap ${d.toFixed(4)}cm`,
      })
    }
  }
  return violations
}

/** Ballistic residual: flight segments must satisfy z''(t) = -G (finite-difference). */
export function checkBallisticResidual(segs: Segment[], beatDur: number, tol = 1): Violation[] {
  const violations: Violation[] = []
  for (const seg of segs) {
    if (seg.kind !== 'flight') continue
    const durSec = (seg.t1 - seg.t0) * beatDur
    if (durSec < 1e-3) continue
    const hSec = Math.min(durSec / 8, 0.01)
    const hBeat = hSec / beatDur
    const tMid = seg.t0 + (seg.t1 - seg.t0) / 2
    const z = (tB: number) => sampleSeg(seg, tB, beatDur)[2]
    const accel = (z(tMid - hBeat) - 2 * z(tMid) + z(tMid + hBeat)) / (hSec * hSec)
    if (Math.abs(accel + G) > tol) {
      violations.push({
        kind: 'ballistic',
        detail: `flight[${seg.t0},${seg.t1}] z''=${accel.toFixed(1)}, expected ${-G}`,
      })
    }
  }
  return violations
}

/**
 * Hand ≡ prop during carry: buildSim constructs a ball's carry segment from
 * the same choreo() call as the carrying hand's segment ending at the same
 * beat (the throw beat = the carry segment's t1), so they must sample
 * identically -- see sim.ts's shared `cLand`/`c` construction. A prop held
 * with others sits beside the hand by its offset, and on a velocity-matched
 * carry of its own, so it is allowed to drift from the hand's path by
 * `multiplexEps`.
 */
export function checkHandEqualsProp(
  sim: Sim,
  beatDur: number,
  eps = 1e-3,
  multiplexEps = 4,
): Violation[] {
  const violations: Violation[] = []
  sim.ballSegs.forEach((segs, ball) => {
    for (const seg of segs) {
      if (seg.kind !== 'carry') continue
      let held: { hand: number; handSeg: CarrySeg; at: number } | undefined
      for (const hand of [0, 1]) {
        for (const h of sim.handSegs[hand]) {
          if (h.kind === 'carry' && h.t1 === seg.t1 && h.props?.includes(ball)) {
            held = { hand, handSeg: h, at: h.props.indexOf(ball) }
          }
        }
      }
      if (!held) {
        violations.push({ kind: 'hand-prop', detail: `ball${ball} @ ${seg.t1} is in no hand` })
        continue
      }
      const { hand, handSeg, at } = held
      const off = handSeg.offsets?.[at] ?? ([0, 0, 0] as Vec3)
      const tol = (handSeg.props?.length ?? 1) > 1 ? multiplexEps : eps
      for (let u = 0; u <= 1; u += 0.25) {
        const tB = seg.t0 + u * (seg.t1 - seg.t0)
        const ballP = sampleTrack(segs, tB, beatDur)
        const handP = sampleTrack(sim.handSegs[hand], tB, beatDur)
        const d = dist(ballP, [handP[0] + off[0], handP[1] + off[1], handP[2] + off[2]])
        if (d > tol) {
          violations.push({
            kind: 'hand-prop',
            detail: `ball${ball} vs hand${hand} @ ${tB.toFixed(3)} gap ${d.toFixed(4)}cm`,
          })
        }
      }
    }
  })
  return violations
}

/**
 * Seamless loop: hand position at t must equal hand position at t+loop.len
 * (hands are fixed physical roles), and so must every ball's: loop.len is a
 * multiple of the pattern's full period, after which each prop is back in
 * the place it started. Samples stay within [loop.start, loop.end -
 * loop.len] so the shifted query point stays inside the simulated
 * steady-state window.
 */
export function checkSeamlessLoop(sim: Sim, beatDur: number, eps = 1e-3): Violation[] {
  const violations: Violation[] = []
  const { start, len, end } = sim.loop
  const span = Math.max(end - len - start, 0)
  const checkHand = (track: Segment[], label: string) => {
    for (let i = 0; i <= 8; i++) {
      const t = start + (i / 8) * span
      const d = dist(sampleTrack(track, t, beatDur), sampleTrack(track, t + len, beatDur))
      if (d > eps) {
        violations.push({
          kind: 'loop',
          detail: `${label} @ ${t.toFixed(2)} vs +${len} gap ${d.toFixed(4)}cm`,
        })
      }
    }
  }
  checkHand(sim.handSegs[0], 'hand0')
  checkHand(sim.handSegs[1], 'hand1')

  // The loop is a multiple of the full period, so every prop is back in
  // its own place, not merely some prop in each place.
  sim.ballSegs.forEach((segs, k) => {
    for (let i = 0; i <= 8; i++) {
      const t = start + (i / 8) * span
      const d = dist(sampleTrack(segs, t, beatDur), sampleTrack(segs, t + len, beatDur))
      if (d > eps) {
        violations.push({
          kind: 'loop',
          detail: `ball${k} @ ${t.toFixed(2)} vs +${len} gap ${d.toFixed(4)}cm`,
        })
      }
    }
  })
  return violations
}

// The reach the IK solver can satisfy before it clamps and visibly shortens
// the arm: the shared body model's arm and shoulder reach (body.ts, which
// animator-three's rig is built from too).
export const REACH_BUDGET_CM = reachOf(BODY)

/** Per-preset reach budget: every choreo control point must stay within arm's reach of its shoulder. */
export function checkReachBudget(
  choreo: ChoreoFn,
  choreoPeriod: number,
  budget = REACH_BUDGET_CM,
): Violation[] {
  const violations: Violation[] = []
  for (const hand of [0, 1] as const) {
    const anchor = BODY.shoulders[hand]
    for (let beat = 0; beat < choreoPeriod; beat++) {
      const e = choreo(hand, beat)
      const pts: [string, Vec3][] = [
        ['thr', e.thr],
        ['cat', e.cat],
        ...e.carryVia.map((p, i): [string, Vec3] => [`carryVia${i}`, p]),
        ...e.emptyVia.map((p, i): [string, Vec3] => [`emptyVia${i}`, p]),
      ]
      for (const [label, p] of pts) {
        const d = dist(p, anchor)
        if (d > budget) {
          violations.push({
            kind: 'reach',
            detail: `hand${hand} beat${beat} ${label} dist ${d.toFixed(1)}cm > ${budget.toFixed(1)}cm`,
            pos: p,
          })
        }
      }
    }
  }
  return violations
}

/**
 * C1 joins: a dwell carry with attached flights must start with the incoming
 * flight's landing velocity and end with the outgoing flight's launch
 * velocity (velocity-matched tangents). Skipped where curve.ts's chord-aware
 * damping legitimately bends the tangent -- read from the same `carryDebug`
 * handle it clamps (its `dampedIn`/`dampedOut` flags), so the skip threshold
 * and the damping ceiling agree by construction rather than via a proxy.
 */
export function checkCarryVelocityMatch(
  segs: Segment[],
  beatDur: number,
  relTol = 0.02,
): Violation[] {
  const violations: Violation[] = []
  // small enough that one-sided truncation error stays negligible even on
  // high-curvature carries (factory's sweep converged only below ~1e-5)
  const hStepBeat = 1e-6
  for (const seg of segs) {
    if (seg.kind !== 'carry') continue
    const durSec = (seg.t1 - seg.t0) * beatDur
    if (durSec < 1e-3) continue
    const handles = carryDebug(seg, beatDur).handles
    if (handles.length === 0) continue
    for (const side of ['in', 'out'] as const) {
      const flight = side === 'in' ? seg.flightIn : seg.flightOut
      if (!flight) continue
      // curve.ts bent this end handle past the chord-aware knee, trading exact
      // velocity continuity for a clean scoop -- so don't assert C1 here.
      const damped = side === 'in' ? handles[0].dampedIn : handles[handles.length - 1].dampedOut
      if (damped) continue
      const v = flightVel(flight, side === 'in' ? 'end' : 'start', beatDur)
      const speed = Math.hypot(v[0], v[1], v[2])
      const t = side === 'in' ? seg.t0 : seg.t1
      const a = sampleSeg(seg, side === 'in' ? t : t - hStepBeat, beatDur)
      const b = sampleSeg(seg, side === 'in' ? t + hStepBeat : t, beatDur)
      const hSec = hStepBeat * beatDur
      const d: Vec3 = [(b[0] - a[0]) / hSec, (b[1] - a[1]) / hSec, (b[2] - a[2]) / hSec]
      const err = Math.hypot(d[0] - v[0], d[1] - v[1], d[2] - v[2])
      if (err > Math.max(speed * relTol, 1)) {
        violations.push({
          kind: 'c1',
          detail: `carry[${seg.t0.toFixed(2)},${seg.t1.toFixed(2)}] ${side}: |dv| ${err.toFixed(1)}cm/s vs |v| ${speed.toFixed(1)}`,
        })
      }
    }
  }
  return violations
}

// Mirrors animator-three's ball mesh radius (mount.ts's
// `SphereGeometry(4.2, ...)`, not imported directly -- animator-core stays
// three-free, see packages/README.md). Update both if the ball size changes.
const PROP_RADIUS_CM = 4.2
export const COLLISION_DIST_CM = PROP_RADIUS_CM * 2

/**
 * Prop collision: no two balls should occupy the same space at the same
 * instant. Samples every ball pair's world position across one loop and
 * reports the closest approach per pair (not one violation per sample) so a
 * sustained overlap doesn't drown out genuinely distinct collisions.
 */
export function checkPropCollision(
  sim: Sim,
  beatDur: number,
  minDist = COLLISION_DIST_CM,
): Violation[] {
  const { start, len } = sim.loop
  const n = sim.ballSegs.length
  const samples = 300
  const worst = new Map<string, { a: number; b: number; d: number; t: number; pos: Vec3 }>()
  for (let i = 0; i <= samples; i++) {
    const t = start + (i / samples) * len
    const positions = sim.ballSegs.map((segs) => sampleTrack(segs, t, beatDur))
    for (let a = 0; a < n; a++) {
      for (let b = a + 1; b < n; b++) {
        const d = dist(positions[a], positions[b])
        if (d < minDist) {
          const key = `${a}|${b}`
          const cur = worst.get(key)
          if (!cur || d < cur.d) {
            const [pa, pb] = [positions[a], positions[b]]
            worst.set(key, {
              a,
              b,
              d,
              t,
              pos: [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2, (pa[2] + pb[2]) / 2],
            })
          }
        }
      }
    }
  }
  return [...worst.values()].map(({ a, b, d, t, pos }) => ({
    kind: 'collision',
    detail: `ball${a} vs ball${b} closest ${d.toFixed(2)}cm < ${minDist.toFixed(1)}cm @ ${t.toFixed(3)}`,
    pos,
  }))
}

export const MAX_HAND_SPEED_CM_S = 2000 // generous "hand didn't teleport" bound, not a tight physical one

/** Max hand speed bound: catches teleporting-hand choreography typos. */
export function checkHandSpeed(
  sim: Sim,
  beatDur: number,
  maxSpeed = MAX_HAND_SPEED_CM_S,
): Violation[] {
  const violations: Violation[] = []
  const { start, len } = sim.loop
  const dtBeat = 0.02
  for (const hand of [0, 1] as const) {
    const track = sim.handSegs[hand]
    let prev = sampleTrack(track, start, beatDur)
    for (let t = start + dtBeat; t <= start + len; t += dtBeat) {
      const p = sampleTrack(track, t, beatDur)
      const v = dist(prev, p) / (dtBeat * beatDur)
      if (v > maxSpeed) {
        violations.push({
          kind: 'hand-speed',
          detail: `hand${hand} @ ${t.toFixed(2)} speed ${v.toFixed(0)}cm/s`,
        })
      }
      prev = p
    }
  }
  return violations
}
