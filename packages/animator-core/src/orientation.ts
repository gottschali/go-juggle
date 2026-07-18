import type { Segment, Vec3 } from './types'

// Prop orientation channel (docs/ANIMATOR_WORKPLAN.md M4). Prior art:
// passist's DwellCurve rotates props about a spin axis with the angle on
// its own eased cubic; gunswap stores axis-angle per snapshot. Here the
// channel is a pure sampling function next to sampleTrack: renderers that
// draw oriented props (clubs, rings -- M5+) call it, everyone else ignores
// it and nothing about position sampling changes.
export type Quat = [number, number, number, number] // [x, y, z, w]

export const QUAT_IDENTITY: Quat = [0, 0, 0, 1]

/**
 * Spin-count generator: full rotations for a throw of height h, standard
 * club convention (3 = single, 4 = double, 5 = triple; holds/zips don't
 * spin). Choreography can override per flight via FlightSeg.spin.
 */
export const spinTurnsForHeight = (h: number): number => Math.max(h - 2, 0)

/** Default spin axis: lateral (x), i.e. end-over-end in the juggling plane. */
export const SPIN_AXIS_LATERAL: Vec3 = [1, 0, 0]

const axisAngle = (axis: Vec3, angle: number): Quat => {
  const len = Math.hypot(axis[0], axis[1], axis[2])
  if (len < 1e-9) return [...QUAT_IDENTITY]
  const s = Math.sin(angle / 2) / len
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)]
}

// smoothstep ease: zero angular velocity at both ends of the carry, per the
// "prop settles in the hand" reading of passist's damped angle Bezier
const ease = (u: number) => u * u * (3 - 2 * u)

/**
 * Samples the prop orientation on a ball track at beat time tB.
 *
 * Flights rotate linearly by 2π·turns about their spin axis (angle 0 at
 * release). Carries settle the prop from the incoming flight's terminal
 * angle to the nearest whole turn (identity orientation, ready for the
 * next release) with an eased profile -- for integer spin counts, every
 * vanilla height, that terminal angle already is a whole turn, so the prop
 * simply holds still in the hand and the channel is exactly loop-periodic.
 */
export function sampleOrientation(segs: Segment[], tB: number): Quat {
  let lo = 0
  let hi = segs.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (segs[mid].t0 <= tB) lo = mid
    else hi = mid - 1
  }
  const seg = segs[lo]
  if (!seg) return [...QUAT_IDENTITY]
  const u = Math.min(1, Math.max(0, (tB - seg.t0) / (seg.t1 - seg.t0)))

  if (seg.kind === 'flight') {
    if (!seg.spin || seg.spin.turns === 0) return [...QUAT_IDENTITY]
    return axisAngle(seg.spin.axis, 2 * Math.PI * seg.spin.turns * u)
  }

  const spin = seg.flightIn?.spin
  if (!spin || spin.turns === 0) return [...QUAT_IDENTITY]
  const a0 = 2 * Math.PI * spin.turns
  const a1 = 2 * Math.PI * Math.round(spin.turns)
  if (a0 === a1) return axisAngle(spin.axis, a0)
  return axisAngle(spin.axis, a0 + (a1 - a0) * ease(u))
}
