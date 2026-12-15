// Invariant checks for the animator engine.
// Each `check*` function returns a list of violations (empty = healthy) so
// tests can assert `toEqual([])` and get a readable failure message instead
// of a single boolean. Engine changes must keep this suite green (see
// packages/README.md).
import { BODY, reachOf, type Body } from './body'
import type { AnimationSpec } from './choreoDoc'
import type { CarrySeg, Segment, Sim, Vec3 } from './types'
import {
  G,
  carryDebug,
  flightVel,
  sampleArmLift,
  sampleHandPose,
  sampleSeg,
  sampleTrack,
} from './curve'
import { solvePose, type Pose, type Side } from './skeleton'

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
    // a carry ends where its last point is, moved by all of its drift
    const last = a.kind === 'carry' ? a.pts[a.pts.length - 1] : a.p1
    const drift = a.kind === 'carry' ? (a.drift ?? [0, 0, 0]) : [0, 0, 0]
    const pa: Vec3 = [last[0] + drift[0], last[1] + drift[1], last[2] + drift[2]]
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
 * with others sits beside the hand by its offset.
 */
export function checkHandEqualsProp(sim: Sim, beatDur: number, eps = 1e-3): Violation[] {
  const violations: Violation[] = []
  // each hand's carries by the beat they end on, the one a held prop's carry ends on too
  const carriesEndingAt = new Map<number, { hand: number; handSeg: CarrySeg }[]>()
  for (const hand of [0, 1]) {
    for (const h of sim.handSegs[hand]) {
      if (h.kind !== 'carry') continue
      const list = carriesEndingAt.get(h.t1) ?? []
      list.push({ hand, handSeg: h })
      carriesEndingAt.set(h.t1, list)
    }
  }
  sim.ballSegs.forEach((segs, ball) => {
    for (const seg of segs) {
      if (seg.kind !== 'carry') continue
      let held: { hand: number; handSeg: CarrySeg; at: number } | undefined
      for (const { hand, handSeg } of carriesEndingAt.get(seg.t1) ?? []) {
        if (handSeg.props?.includes(ball)) held = { hand, handSeg, at: handSeg.props.indexOf(ball) }
      }
      if (!held) {
        violations.push({ kind: 'hand-prop', detail: `ball${ball} @ ${seg.t1} is in no hand` })
        continue
      }
      const { hand, handSeg, at } = held
      const from = handSeg.offsets?.[at] ?? ([0, 0, 0] as Vec3)
      const to = handSeg.offsetsTo?.[at] ?? from
      for (let u = 0; u <= 1; u += 0.25) {
        const tB = seg.t0 + u * (seg.t1 - seg.t0)
        const ballP = sampleTrack(segs, tB, beatDur)
        const handP = sampleTrack(sim.handSegs[hand], tB, beatDur)
        const w = handSeg.ease ? u * u * (3 - 2 * u) : u
        const off = from.map((f, k) => f + (to[k] - f) * w)
        const d = dist(ballP, [handP[0] + off[0], handP[1] + off[1], handP[2] + off[2]])
        if (d > eps) {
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
export function checkReachBudget(spec: AnimationSpec, budget = REACH_BUDGET_CM): Violation[] {
  const violations: Violation[] = []
  for (const hand of [0, 1] as const) {
    const anchor = BODY.shoulders[hand]
    // each point of the movement once, however often the pattern repeats it
    const seen = new Set<string>()
    for (const e of spec.events[hand]) {
      const pts: [string, Vec3][] = [
        ['thr', e.thr],
        ['cat', e.cat],
        ...e.carryVia.map((p, i): [string, Vec3] => [`carryVia${i}`, p]),
        ...e.emptyVia.map((p, i): [string, Vec3] => [`emptyVia${i}`, p]),
      ]
      for (const [label, p] of pts) {
        const d = dist(p, anchor)
        const key = `${label}|${p.join(',')}`
        if (d > budget && !seen.has(key)) {
          seen.add(key)
          violations.push({
            kind: 'reach',
            detail: `hand${hand} beat${e.beat} ${label} dist ${d.toFixed(1)}cm > ${budget.toFixed(1)}cm`,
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

/** How long (beats) before a hand holds props together they may come within a prop of each other, landing side by side. */
const GATHER_BEATS = 0.35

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
  // Props a hand catches to hold together (a multiplex gathered) lie side by
  // side, touching or nearly, and come together as the last of them lands:
  // not a collision while they do.
  const together = new Map<string, [number, number][]>()
  for (const segs of sim.handSegs) {
    for (const seg of segs) {
      if (seg.kind !== 'carry' || (seg.props?.length ?? 0) < 2) continue
      const props = seg.props!
      for (let i = 0; i < props.length; i++) {
        for (let j = i + 1; j < props.length; j++) {
          const key = `${Math.min(props[i], props[j])}|${Math.max(props[i], props[j])}`
          const list = together.get(key) ?? []
          list.push([seg.t0 - GATHER_BEATS, seg.t1])
          together.set(key, list)
        }
      }
    }
  }
  const held = (a: number, b: number, t: number) =>
    (together.get(`${a}|${b}`) ?? []).some(([t0, t1]) => t >= t0 && t <= t1)
  const worst = new Map<string, { a: number; b: number; d: number; t: number; pos: Vec3 }>()
  for (let i = 0; i <= samples; i++) {
    const t = start + (i / samples) * len
    const positions = sim.ballSegs.map((segs) => sampleTrack(segs, t, beatDur))
    for (let a = 0; a < n; a++) {
      for (let b = a + 1; b < n; b++) {
        const d = dist(positions[a], positions[b])
        if (d < minDist && !held(a, b, t)) {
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

// Mirrors animator-three's stick figure (rig.ts's ARM_R, the upper arm's
// radius; its forearm is a little thinner), not imported for the same reason
// as the prop radius. Two arms closer than two of these are through each other.
const ARM_RADIUS_CM = 0.02 * BODY.height
export const ARM_CLEARANCE_CM = ARM_RADIUS_CM * 2

/** The closest points of segments p0-p1 and q0-q1, and how far apart they are. */
function closestOfSegments(p0: Vec3, p1: Vec3, q0: Vec3, q1: Vec3) {
  const d1: Vec3 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]]
  const d2: Vec3 = [q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]]
  const r: Vec3 = [p0[0] - q0[0], p0[1] - q0[1], p0[2] - q0[2]]
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const clamp = (x: number) => Math.min(1, Math.max(0, x))
  const [a, e, b, c, f] = [dot(d1, d1), dot(d2, d2), dot(d1, d2), dot(d1, r), dot(d2, r)]
  const den = a * e - b * b
  let s = den > 1e-9 ? clamp((b * f - c * e) / den) : 0
  let t = e > 1e-9 ? (b * s + f) / e : 0
  if (t < 0 || t > 1) {
    t = clamp(t)
    s = a > 1e-9 ? clamp((b * t - c) / a) : 0
  }
  const p: Vec3 = [p0[0] + d1[0] * s, p0[1] + d1[1] * s, p0[2] + d1[2] * s]
  const q: Vec3 = [q0[0] + d2[0] * t, q0[1] + d2[1] * t, q0[2] + d2[2] * t]
  return { d: dist(p, q), mid: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2] as Vec3 }
}

/**
 * How close a pose's arms come, and where: forearm against forearm, or a
 * forearm against the other upper arm (the upper arms can't meet).
 */
export function armsGap(pose: Pose) {
  const upper = (s: Side) => [pose[`shoulder${s}`].pos, pose[`elbow${s}`].pos] as const
  const fore = (s: Side) => [pose[`elbow${s}`].pos, pose[`palm${s}`].pos] as const
  const pairs = [
    ['forearms', closestOfSegments(...fore(0), ...fore(1))],
    ['right forearm and left upper arm', closestOfSegments(...fore(0), ...upper(1))],
    ['left forearm and right upper arm', closestOfSegments(...upper(0), ...fore(1))],
  ] as const
  return pairs.reduce((m, p) => (p[1].d < m[1].d ? p : m))
}

/**
 * Arm clearance: the arms must not pass through each other, as they would
 * where the hands cross at one height and depth (a Mills mess or crossed
 * arms taken from a Juggling Lab table, whose hands are points) if buildSim
 * didn't take one arm over the other. Poses the body as the scene does
 * (animator-three's mount.ts: the palms where the hands are, the forearm
 * twisted by the hand's pose, the elbow lifted or tucked by the arm's over or
 * under) over one cycle of the hands' paths, and
 * reports each time the arms come closer than `minDist`, at its closest:
 * forearm against forearm, or a forearm against the other upper arm.
 */
export function checkArmClearance(
  sim: Sim,
  beatDur: number,
  body: Body = BODY,
  minDist = ARM_CLEARANCE_CM,
): Violation[] {
  const { start } = sim.loop
  // the arms follow the hands alone, so their cycle is the hands' paths'
  const len = sim.pathLen
  const samples = Math.max(120, Math.ceil(len * 30))
  type Contact = { d: number; t: number; pos: Vec3; what: string; from: number; to: number }
  const contacts: Contact[] = []
  let open: Contact | null = null
  for (let i = 0; i < samples; i++) {
    const t = start + (i / samples) * len
    const hands = [0, 1].map((h) => sampleTrack(sim.handSegs[h], t, beatDur)) as [Vec3, Vec3]
    // A hand on its own side keeps its whole arm there: the elbow is pushed
    // outward and the shoulder is further out still. So while each hand is
    // more than half the clearance from the middle, the arms can't meet, and
    // the pose (the costly part) is left unsolved.
    if (hands[0][0] >= minDist / 2 && hands[1][0] <= -minDist / 2) {
      open = null
      continue
    }
    const twist = [0, 1].map(
      (h) => (h === 0 ? -1 : 1) * sampleHandPose(sim.handSegs[h], t).twist * 2 * Math.PI,
    ) as [number, number]
    const armLift = [0, 1].map((h) => sampleArmLift(sim.handSegs[h], t)) as [number, number]
    const [what, c] = armsGap(solvePose({ hands, forearmTwist: twist, armLift }, body))
    if (c.d >= minDist) {
      open = null
      continue
    }
    if (!open) {
      open = { d: Infinity, t, pos: c.mid, what, from: i, to: i }
      contacts.push(open)
    }
    open.to = i
    if (c.d < open.d) Object.assign(open, { d: c.d, t, pos: c.mid, what })
  }
  // The cycle repeats: a contact running past its end is the one it began with.
  const [first, last] = [contacts[0], contacts[contacts.length - 1]]
  if (contacts.length > 1 && first.from === 0 && last.to === samples - 1) {
    contacts.pop()
    if (last.d < first.d)
      Object.assign(first, { d: last.d, t: last.t, pos: last.pos, what: last.what })
  }
  return contacts.map(({ d, t, pos, what }) => ({
    kind: 'arms',
    detail: `${what} ${d.toFixed(1)}cm apart < ${minDist.toFixed(1)}cm @ ${t.toFixed(2)}`,
    pos,
  }))
}

export const MAX_HAND_SPEED_CM_S = 2000 // generous "hand didn't teleport" bound, not a tight physical one

/**
 * A hand faster than this (cm/s) has jumped rather than moved: a juggler's
 * hand peaks at a few metres a second (a cascade's at 2.5 to 5), a slam a
 * little more. Movements read from a GIF that glitch, or a point dragged
 * the wrong way, go well past it.
 */
export const HAND_JUMP_CM_S = 900

/**
 * Jumps: each stretch of one period of the hands' paths where a hand moves
 * faster than `maxSpeed`, once, at its fastest. An advisory warning, which
 * buildSim reports, unlike the budget of checkHandSpeed.
 */
export function checkHandJumps(sim: Sim, beatDur: number, maxSpeed = HAND_JUMP_CM_S): Violation[] {
  const violations: Violation[] = []
  const { start } = sim.loop
  const len = sim.pathLen
  const dtBeat = 0.02
  for (const hand of [0, 1] as const) {
    const track = sim.handSegs[hand]
    let prev = sampleTrack(track, start, beatDur)
    let run: { v: number; t: number; pos: Vec3 } | null = null
    const close = () => {
      if (!run) return
      violations.push({
        kind: 'jump',
        detail: `hand${hand} @ ${run.t.toFixed(2)} moves ${run.v.toFixed(0)}cm/s > ${maxSpeed}cm/s`,
        pos: run.pos,
      })
      run = null
    }
    for (let t = start + dtBeat; t <= start + len + 1e-9; t += dtBeat) {
      const p = sampleTrack(track, t, beatDur)
      const v = dist(prev, p) / (dtBeat * beatDur)
      if (v > maxSpeed) {
        if (!run || v > run.v) run = { v, t, pos: p }
      } else close()
      prev = p
    }
    close()
  }
  return violations
}

/** Max hand speed bound: catches teleporting-hand choreography typos. */
export function checkHandSpeed(
  sim: Sim,
  beatDur: number,
  maxSpeed = MAX_HAND_SPEED_CM_S,
): Violation[] {
  const violations: Violation[] = []
  // one period of the hands' paths: they repeat after it, however long the props take
  const { start } = sim.loop
  const len = sim.pathLen
  const dtBeat = 0.02
  for (const hand of [0, 1] as const) {
    const track = sim.handSegs[hand]
    let prev = sampleTrack(track, start, beatDur)
    for (let t = start + dtBeat; t <= start + len + 1e-9; t += dtBeat) {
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
