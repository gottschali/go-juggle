import type { ChoreoEvent, ChoreoFn, Vec3 } from '@gojuggle/animator-core'

// JL hands-table -> ChoreoFn conversion (docs/ANIMATOR_WORKPLAN.md M4).
//
// ## Plane mapping (the "JL-2D -> Vec3" documentation the workplan asks for)
//
// A `hands=` coordinate is textually `(x[, z[, y]])` in cm: x lateral,
// z vertical, y front/back -- mostly 2D points in the lateral-vertical
// juggling plane. parseJlHands already reorders that to the JML event frame
// `[x, y, z]` (z up). This module maps JML frame -> engine frame:
//
//   engine = [ base.x ± x,  base.y + y,  base.z + z ]
//
// The engine's Vec3 is the same axis order (x lateral, y depth, z up) but
// *absolute*: JL coords are offsets from the juggler's hand home position,
// so they ride on `base` (default [0, 0, 100] -- hands ~100 cm up, matching
// the hand height the animator-presets choreographies and the
// animator-three rig assume). The `±` is the JL convention that tables are
// authored for the right hand and the left hand mirrors x (hand 1 here;
// buildSim throws with hand = beat % 2, right hand on even beats, matching
// JL's rightOnEven default).
//
// ## Beat-table semantics (from jl-hands.json _meta / docs/PRIOR_ART.md)
//
// Entry b describes one full cycle of the hand that throws at beat b:
// coords[0] is that throw's position; coords 1..catchIndex-1 are via points
// for the now-empty hand; coords[catchIndex] is where it catches the next
// incoming prop (the catch *preceding its next throw at beat b+2*); coords
// after catchIndex carry that prop toward the beat-b+2 throw. Hence for the
// ChoreoEvent at beat b, the catch and carry-via points come from entry
// (b - 2) mod period, while throw and empty-via points come from entry b.
// `null` coords mean "let the curve interpolate" and simply drop out.
export interface JlChoreo {
  fn: ChoreoFn
  /** buildSim choreoPeriod: table period, doubled if odd so hand parity realigns. */
  period: number
}

/** Structural supertype of jlHands.ts's JlHandsBeat that raw jl-hands.json data also satisfies. */
export interface JlBeatLike {
  coords: (readonly number[] | null)[]
  catchIndex: number
}

export const JL_HAND_BASE: Vec3 = [0, 0, 100]

export function jlHandsToChoreo(beats: readonly JlBeatLike[], base: Vec3 = JL_HAND_BASE): JlChoreo {
  const P = beats.length
  if (P === 0) throw new Error('empty hands table')
  const toVec3 = (c: readonly number[], hand: number): Vec3 => [
    base[0] + (hand === 0 ? c[0] : -c[0]),
    base[1] + (c[1] ?? 0),
    base[2] + (c[2] ?? 0),
  ]
  const nonNull = (cs: (readonly number[] | null)[]) =>
    cs.filter((c): c is readonly number[] => c !== null)

  const fn: ChoreoFn = (hand, beat): ChoreoEvent => {
    const eT = beats[((beat % P) + P) % P]
    const eC = beats[(((beat - 2) % P) + P) % P]
    return {
      thr: toVec3(eT.coords[0]!, hand),
      cat: toVec3(eC.coords[eC.catchIndex]!, hand),
      carryVia: nonNull(eC.coords.slice(eC.catchIndex + 1)).map((c) => toVec3(c, hand)),
      emptyVia: nonNull(eT.coords.slice(1, eT.catchIndex)).map((c) => toVec3(c, hand)),
    }
  }
  return { fn, period: P % 2 === 0 ? P : P * 2 }
}
