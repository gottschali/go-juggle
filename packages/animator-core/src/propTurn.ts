import { segmentU } from './curve'
import {
  heldEnds,
  landsReversed,
  PROP_SPINS,
  spinFrame,
  spinTurns,
  swapsInLoop,
  turnOver,
  type Spin,
} from './spin'
import type { CarrySeg, FlightSeg, Segment, Sim, Vec3 } from './types'
import { add, cross, dot, normalize, qAxisAngle, qMul, qRotate, scale, type Quat } from './vec'

// How a prop is turned at every moment of its track, for every view that
// draws one: the 3D scene's meshes and the flat previews alike.

/**
 * What turning a kind of prop is like. In its own frame its symmetry axis (a
 * club's body, the face of a ring) is along +Z, and it reaches from the hand
 * along +Y (forward from the hand, or up when it points forward).
 */
export interface PropTurning {
  /** The spins it is thrown with, by a name the UI labels, the first being its default. */
  spins: Record<string, Spin>
  /**
   * The way to its other end from the one it is held by, for a prop that half a
   * turn lands the wrong way round: a club's body, a ring's far side.
   */
  reaches?: Vec3
  /**
   * Turns in its own frame that leave it looking the same, its grip in the
   * same place: a ring flipped over the line from its grip through its
   * middle. A hand holding it turns it only to the nearest of these to the
   * next release, not the whole way round.
   */
  lookAlikes?: Quat[]
  /**
   * Whether a spinning catch carries on turning a little the way it came in
   * before the hand turns it to the next release (a club's follow-through).
   */
  followThrough?: boolean
}

/** The props that are turned; any other (a ball) looks the same from every side. */
export const PROP_TURNING = {
  ring: { spins: PROP_SPINS.ring, reaches: [0, 1, 0], lookAlikes: [[0, 1, 0, 0]] },
  club: { spins: PROP_SPINS.club, reaches: [0, 0, 1], followThrough: true },
  teapot: { spins: PROP_SPINS.teapot },
} satisfies Record<string, PropTurning>

/** One hand's release pose and the scene axis its spins turn around. */
interface HandSpin {
  release: Quat
  /** Signed: a reverse spin, or a negative orient, turns the other way. */
  axis: Vec3 | null
}

/** A spin, and each hand's frame of it. */
interface ThrownSpin {
  spin: Spin
  hands: [HandSpin, HandSpin]
}

/** A prop's resolved spin, and the ends it is held by. */
export interface PropMotion extends ThrownSpin {
  turning: PropTurning
  /** The spins it is thrown with later on, each from the flights on or after a beat, in order. */
  later: (ThrownSpin & { from: number })[]
  /** The end each flight of the prop's track is thrown and caught by (heldEnds). */
  ends: Map<Segment, [0 | 1, 0 | 1]>
  /** Whether each lap of the loop is played with the ends the other way round from the last (swapsInLoop). */
  swaps: boolean
  /** Whether the lap being played is (playLap). */
  swapped: boolean
}

// The juggler's frame in the scene: z up, y forward, x to the right hand.
const UP: Vec3 = [0, 0, 1]
const FRONT: Vec3 = [0, 1, 0]
/** What a normal end-over-end spin turns around: the top toward the juggler. */
const END_OVER_END: Vec3 = [1, 0, 0]

/** The rotation whose frame has these axes (unit, square to each other). */
function fromAxes(x: Vec3, y: Vec3, z: Vec3): Quat {
  const trace = x[0] + y[1] + z[2]
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1)
    return [(y[2] - z[1]) * s, (z[0] - x[2]) * s, (x[1] - y[0]) * s, 0.25 / s]
  }
  if (x[0] > y[1] && x[0] > z[2]) {
    const s = 2 * Math.sqrt(1 + x[0] - y[1] - z[2])
    return [0.25 * s, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]
  }
  if (y[1] > z[2]) {
    const s = 2 * Math.sqrt(1 + y[1] - x[0] - z[2])
    return [(y[0] + x[1]) / s, 0.25 * s, (z[1] + y[2]) / s, (z[0] - x[2]) / s]
  }
  const s = 2 * Math.sqrt(1 + z[2] - x[0] - y[1])
  return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, 0.25 * s, (x[1] - y[0]) / s]
}

const qDot = (a: Quat, b: Quat) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]

/** The rotation `t` (0 to 1) of the way from `a` to `b`, the shorter way round. */
function qSlerp(a: Quat, b: Quat, t: number): Quat {
  const d = qDot(a, b)
  const cos = Math.min(1, Math.abs(d))
  const angle = Math.acos(cos)
  const sin = Math.sin(angle)
  const near = sin < 1e-6
  const ka = near ? 1 - t : Math.sin((1 - t) * angle) / sin
  const kb = (d < 0 ? -1 : 1) * (near ? t : Math.sin(t * angle) / sin)
  return [0, 1, 2, 3].map((i) => ka * a[i] + kb * b[i]) as Quat
}

const smoothstep = (x: number, from = 0) => {
  const t = Math.min(1, Math.max(0, (x - from) / (1 - from)))
  return t * t * (3 - 2 * t)
}

function handSpin(spin: Spin, hand: number): HandSpin {
  const { dir: z, axis } = spinFrame(spin, hand)
  // The prop reaches forward from the hand (+Y), or up when it points forward or back.
  const ref = Math.abs(dot(z, FRONT)) > 0.9 ? UP : FRONT
  const y = normalize(add(ref, scale(z, -dot(ref, z))))
  return { release: fromAxes(cross(y, z), y, z), axis }
}

/** The spin a flight of the prop is thrown with, its first where no flight is given. */
export const thrownSpin = (m: Pick<PropMotion, 'spin' | 'hands' | 'later'>, f?: FlightSeg) =>
  (f && m.later.findLast(({ from }) => from <= f.t0)) ?? m

/**
 * How a prop thrown with `spin` (its default if left out) turns along its
 * track, the sim's `loop` over and over; with `later`, thrown with other
 * spins from some beats on, in order.
 */
export function propMotion(
  turning: PropTurning,
  spin?: Spin | null,
  segs: readonly Segment[] = [],
  loop?: Sim['loop'],
  later: { from: number; spin?: Spin | null }[] = [],
): PropMotion {
  const thrown = (s?: Spin | null): ThrownSpin => {
    const own = s ?? Object.values(turning.spins)[0]
    return { spin: own, hands: [handSpin(own, 0), handSpin(own, 1)] }
  }
  const spins = {
    ...thrown(spin),
    later: later.map((l) => ({ from: l.from, ...thrown(l.spin) })),
  }
  const { reaches } = turning
  const ends: PropMotion['ends'] = reaches
    ? heldEnds(segs, (f, catcher) => {
        const { spin: s, hands } = thrownSpin(spins, f)
        const thrower = hands[f.hand ?? 0]
        // Which way the prop reaches from each hand.
        const reach = (h: HandSpin) => qRotate(h.release, reaches)
        return landsReversed(
          spinTurns(s, f.height),
          thrower.axis,
          reach(thrower),
          reach(hands[catcher]),
        )
      })
    : new Map()
  const swaps = loop !== undefined && swapsInLoop(ends, loop)
  return { turning, ...spins, ends, swaps, swapped: false }
}

/**
 * Turns the prop to a lap of the loop, counted from 0 where it begins held by
 * the end it is made to be held at. Which end it is held by follows from the
 * lap alone, so a motion worked out again mid play carries on as it was.
 */
export function playLap(m: PropMotion, lap: number) {
  m.swapped = m.swaps && lap % 2 !== 0
}

/** The end a prop is held by in a segment: a flight's throw (u 0) or catch (1), or a hold. */
export function heldEnd(m: PropMotion, seg: Segment, u: 0 | 1 = 0): 0 | 1 {
  if (seg.kind === 'flight') {
    const end = m.ends.get(seg)?.[u] ?? 0
    return m.swapped ? (end ? 0 : 1) : end
  }
  if (seg.flightOut) return heldEnd(m, seg.flightOut, 0)
  return seg.flightIn ? heldEnd(m, seg.flightIn, 1) : 0
}

/** Which way a prop turned by `q` reaches along its axis from the end it is held by. */
const along = (q: Quat, end: 0 | 1): Vec3 => qRotate(q, [0, 0, end ? -1 : 1])

// A 1 passes hand to hand with a club's body just above horizontal. A
// spinning catch follows through this far, the deepest a third of the way
// through the hold, before the hand turns it to the release.
const HANDOFF_PITCH = Math.PI / 18
const FOLLOW_THROUGH = Math.PI / 4
const FOLLOW_THROUGH_END = 1 / 3
// A catch of a club turning upright (end over end, a flat front) instead lets
// its body drop this far below where it was caught, then swings it back up
// into the throw.
const CATCH_DIP = Math.PI * 0.3

/** A prop's rotation a fraction u through a flight. */
export function flightTurn(m: PropMotion, f: FlightSeg, u: number): Quat {
  const { spin, hands } = thrownSpin(m, f)
  const { release, axis } = hands[f.hand ?? 0]
  const turns = spinTurns(spin, f.height)
  // held by its other end, it is the other way round
  const q = axis && heldEnd(m, f) ? qMul(qAxisAngle(axis, Math.PI), release) : release
  if (axis && turns > 0) return qMul(qAxisAngle(axis, 2 * Math.PI * turns * u), q)
  return m.turning.followThrough && f.height <= 1
    ? qMul(qAxisAngle(END_OVER_END, HANDOFF_PITCH), q)
    : q
}

/** A held prop's rotation a fraction u through its hold. */
function holdTurn(m: PropMotion, seg: CarrySeg, u: number): Quat {
  const { followThrough, lookAlikes } = m.turning
  const hand = thrownSpin(m, seg.flightOut ?? seg.flightIn).hands[seg.hand ?? 0]
  const caught = seg.flightIn ? flightTurn(m, seg.flightIn, 1) : hand.release
  let thrown = seg.flightOut ? flightTurn(m, seg.flightOut, 0) : hand.release
  // A prop that looks the same turned some way is turned only to the nearest such
  // pose: a ring caught from the other hand faces the other way, which is the
  // same ring, and is not turned over in the hold.
  for (const same of lookAlikes ?? []) {
    const other = qMul(thrown, same)
    if (Math.abs(qDot(other, caught)) > Math.abs(qDot(thrown, caught))) thrown = other
  }
  if (!followThrough) return qSlerp(caught, thrown, smoothstep(u))
  const end = heldEnd(m, seg)
  const over = turnOver(along(caught, end), along(thrown, end), hand.axis)
  if (over !== null) return qMul(qAxisAngle(hand.axis!, over * smoothstep(u)), caught)
  const came = thrownSpin(m, seg.flightIn)
  const spun = seg.flightIn && spinTurns(came.spin, seg.flightIn.height) > 0
  const inAxis = spun ? came.hands[seg.flightIn!.hand ?? 0].axis : null
  if (!inAxis) return qSlerp(caught, thrown, smoothstep(u))
  // Turn it the follow-through's way, slowing to a stop, then ease to the release.
  // A club turning upright (about a level axis) drops its tip whichever way
  // it spins; one turning flat carries on the way it came in.
  const b = FOLLOW_THROUGH_END
  const shape = u < b ? 1 - (1 - u / b) ** 2 : 1 - smoothstep(u, b)
  const upright = Math.abs(inAxis[2]) < 0.1
  const lifts = cross(inAxis, along(caught, end))[2] > 0
  const angle = shape * (upright ? (lifts ? -CATCH_DIP : CATCH_DIP) : FOLLOW_THROUGH)
  return qMul(qAxisAngle(inAxis, angle), qSlerp(caught, thrown, smoothstep(u, b)))
}

/** A prop's rotation at beat tB, in the segment of its track that is in. */
export function propTurn(m: PropMotion, seg: Segment | undefined, tB: number): Quat {
  if (!seg) return m.hands[0].release
  const u = segmentU(seg, tB)
  return seg.kind === 'flight' ? flightTurn(m, seg, u) : holdTurn(m, seg, u)
}
