import type { FlightSeg, Segment, Sim, Vec3 } from './types'

/**
 * An axis in the throwing hand's frame, as in Varkor's rotation notation:
 * `x` points out to the throwing hand's side, `y` up, `z` forward. Being the
 * hand's, a left hand's throw is the right hand's mirrored.
 */
export type SpinAxis = 'x' | 'y' | 'z'

/** A direction along a SpinAxis: `+z` forward, `-z` back to the juggler. */
export type SpinDirection = `${'+' | '-'}${SpinAxis}`

/**
 * How a prop leaves the hand and turns in the air (Varkor's notation:
 * `{ orient: '+z', axis: 'x' }` is `zx`, a club's normal throw).
 *
 * - `orient`: where the prop's symmetry axis points at release: a club's
 *   body, the face of a ring.
 * - `axis`: what it turns around; none for a flat (no spin).
 * - Normal turning is the top toward the juggler (`x`), the inner side toward
 *   the juggler (`y`), or the top inward (`z`). `reverse` turns the other
 *   way, and so does a negative `orient` (both cancel out, as in Varkor's).
 * - `turns`: whole or half turns in the air, the same for every throw of
 *   height 2 or more; `'auto'` (the default) from the throw's height, a 3 a
 *   single and a 5 a double.
 */
export interface Spin {
  orient: SpinDirection
  axis?: SpinAxis
  reverse?: boolean
  turns?: number | 'auto'
}

/**
 * The turns a spinning prop makes on a throw of this height (in beats),
 * as jugglers count them: none below a 3, a single on a 3, a double on a 5,
 * one more every two heights.
 */
export const autoSpinTurns = (height: number): number =>
  height < 3 ? 0 : Math.floor((height - 1) / 2)

/** A throw's turns: none below a 2; 'auto' a single on a 3 and a double on a 5. */
export function spinTurns(spin: Spin, height: number): number {
  if (!spin.axis || height < 2) return 0
  const turns = spin.turns ?? 'auto'
  return turns === 'auto' ? autoSpinTurns(height) : turns
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/** `v` turned by `angle` about a unit axis (right-handed). */
export function turnVec(v: Vec3, axis: Vec3, angle: number): Vec3 {
  const [c, s, d] = [Math.cos(angle), Math.sin(angle), dot(axis, v) * (1 - Math.cos(angle))]
  const [ax, ay, az] = axis
  const cross: Vec3 = [ay * v[2] - az * v[1], az * v[0] - ax * v[2], ax * v[1] - ay * v[0]]
  return [0, 1, 2].map((i) => v[i] * c + cross[i] * s + axis[i] * d) as Vec3
}

/** Out to a hand's side (x to the right hand, y forward, z up). */
const handVec = (axis: SpinAxis, hand: number): Vec3 =>
  axis === 'x' ? [hand === 1 ? -1 : 1, 0, 0] : axis === 'y' ? [0, 0, 1] : [0, 1, 0]

/**
 * A spin as a hand throws it, in the scene (x to the right hand, y forward, z
 * up): where the prop's symmetry axis points at release, and what it turns
 * around (right-handed): `x` the top toward the juggler, `y` the inner side
 * toward them, `z` the top in. A reverse, or a negative orient, turns the other way.
 */
export function spinFrame(spin: Spin, hand: number): { dir: Vec3; axis: Vec3 | null } {
  const sign = spin.orient[0] === '-' ? -1 : 1
  const out = hand === 1 ? -1 : 1
  const scaled = (v: Vec3, k: number) => v.map((c) => c * k) as Vec3
  const turn: Record<SpinAxis, Vec3> = { x: [1, 0, 0], y: [0, 0, out], z: [0, -out, 0] }
  return {
    dir: scaled(handVec(spin.orient[1] as SpinAxis, hand), sign),
    axis: spin.axis ? scaled(turn[spin.axis], sign * (spin.reverse ? -1 : 1)) : null,
  }
}

/**
 * How a hand turns a long prop it caught pointing the opposite way (`from`)
 * from how it throws it (`to`), as a club thrown out to the side lands in the
 * other hand: the angle about the axis its next throw turns around. In a flat
 * front that is on the way it is thrown, its tip swinging down and through;
 * lying flat (a helicopter), round the front. Null when it is not opposite.
 */
export function turnOver(from: Vec3, to: Vec3, axis: Vec3 | null): number | null {
  if (!axis || dot(from, to) > -0.9 || Math.abs(dot(axis, from)) > 0.5) return null
  const lying = Math.abs(axis[2]) > 0.9
  return lying && turnVec(from, axis, Math.PI / 2)[1] < 0 ? -Math.PI : Math.PI
}

/**
 * Whether a flight lands a prop to be held by its other end: after a half
 * turn about an axis across the way it reaches from the hand (`from`), it
 * reaches back. Caught by a hand that holds it mirrored (`to`, a flat front
 * thrown across), it lands just as that hand holds it.
 */
export const landsReversed = (turns: number, axis: Vec3 | null, from: Vec3, to: Vec3) =>
  axis !== null && isHalfTurned(turns) && Math.abs(dot(axis, from)) < 0.5 && dot(from, to) > 0

/**
 * Which end each flight of a prop's track is thrown and caught by: 0 the end
 * it is made to be held at, 1 the other. A half turn lands it the wrong way
 * round, and it stays so in the hand until another half turn brings it back.
 * `swaps` says whether a flight, caught by a hand, changes the end.
 */
export function heldEnds(
  segs: readonly Segment[],
  swaps: (flight: FlightSeg, catcher: number) => boolean,
): Map<Segment, [0 | 1, 0 | 1]> {
  const ends = new Map<Segment, [0 | 1, 0 | 1]>()
  let end: 0 | 1 = 0
  segs.forEach((seg, i) => {
    if (seg.kind !== 'flight') return
    const from = end
    if (swaps(seg, segs[i + 1]?.hand ?? seg.hand ?? 0)) end = end ? 0 : 1
    ends.set(seg, [from, end])
  })
  return ends
}

/**
 * Whether a prop ends the sim's loop held by its other end than it began it:
 * one that makes an odd number of half turned throws in a loop, which
 * then plays the next loop the other way round.
 */
export function swapsInLoop(ends: ReturnType<typeof heldEnds>, { start, len }: Sim['loop']) {
  const endAt = (t: number) => {
    for (const [seg, [from]] of ends) if (seg.t0 >= t) return from
    return 0
  }
  return endAt(start) !== endAt(start + len)
}

/** Whether so many turns leave a prop half turned round. */
export const isHalfTurned = (turns: number) => Math.round(turns * 2) % 2 !== 0

const SPIN_ORIENT = /^[+-][xyz]$/
const SPIN_AXES: readonly unknown[] = ['x', 'y', 'z']
/** The most turns a spin may ask for, in halves. */
export const MAX_SPIN_TURNS = 6

/**
 * A spin read back from storage or a link, in its shortest form (no 'auto',
 * no reverse of false), so that equal spins compare equal; null for
 * anything that is not one.
 */
export function readSpin(raw: unknown): Spin | null {
  if (!raw || typeof raw !== 'object') return null
  const { orient, axis, reverse, turns } = raw as Record<string, unknown>
  if (typeof orient !== 'string' || !SPIN_ORIENT.test(orient)) return null
  if (axis !== undefined && !SPIN_AXES.includes(axis)) return null
  const counted =
    typeof turns === 'number' && turns > 0 && turns <= MAX_SPIN_TURNS && Number.isInteger(2 * turns)
  if (turns !== undefined && turns !== 'auto' && !counted) return null
  return {
    orient: orient as SpinDirection,
    ...(axis !== undefined && { axis: axis as SpinAxis }),
    ...(axis !== undefined && reverse === true && { reverse }),
    ...(axis !== undefined && counted && { turns }),
  }
}

/**
 * The spins each turning prop is thrown with, by a name the UI labels, the
 * first being its default. Here rather than with the meshes, so a page can
 * name a spin without loading three.js.
 */
export const PROP_SPINS = {
  ring: {
    basic: { orient: '+x' },
    pancake: { orient: '+y', axis: 'x' },
    helicopter: { orient: '+x', axis: 'y' },
    flat: { orient: '+y' },
    flatFront: { orient: '+z' },
    outsidePancake: { orient: '+y', axis: 'z' },
  },
  club: {
    normal: { orient: '+z', axis: 'x' },
    flat: { orient: '+z' },
    helicopter: { orient: '+x', axis: 'y' },
    flatFront: { orient: '+x', axis: 'z' },
    dip: { orient: '-x', axis: 'z' },
    overhead: { orient: '-z', axis: 'x' },
  },
  teapot: { tumble: { orient: '+y', axis: 'x' } },
} satisfies Record<string, Record<string, Spin>>
