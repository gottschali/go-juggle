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
