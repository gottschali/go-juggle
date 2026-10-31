// Where the balls are on the game's stage, as a pure function of the beat
// clock. The motion comes from the animator packages: hands follow the
// cascade preset's throw and catch points, flights are the animator's
// ballistic arcs (`sampleSeg` under `G`), and the figure is its body model.
// Everything is in the animator's scene frame: cm, x lateral (hand 0 on +x),
// z up, the juggling plane at y = 0, so a drawing flips z to screen y.

import { BODY, G, lerp3, sampleSeg, type FlightSeg, type Vec3 } from '@gojuggle/animator-core'
import { PRESETS } from '@gojuggle/animator-presets'
import type { Flight } from './engine'

/** The visible part of the scene, in cm. */
export const STAGE = { xMin: -100, xMax: 100, zMin: -8, zMax: 270 }

/** A ball is caught this many beats before it is thrown again, and rests in the hand until then. */
export const HOLD_BEATS = 0.5

/** How high above the hands the highest throw's apex reaches, in cm. */
const TOP_APEX_CM = 140

export interface Point {
  x: number
  z: number
}

const choreo = PRESETS.cascade.fn

/** Hand 0 (on +x) throws on even beats, hand 1 on odd ones, also before the first beat. */
const handOf = (beat: number) => Math.abs(beat % 2)

/** The throw and catch points of the hand that acts on `beat`. */
function handPoints(beat: number): { thr: Vec3; cat: Vec3 } {
  const { thr, cat } = choreo(handOf(beat), beat)
  return { thr, cat }
}

/** Where a hand rests, for drawing it. */
export function handPosition(hand: number): Point {
  const { thr, cat } = handPoints(hand)
  return { x: (thr[0] + cat[0]) / 2, z: (thr[2] + cat[2]) / 2 }
}

/**
 * The duration of a beat in the drawn physics, in seconds. It is not the game's
 * pace (the player's clock sets that): it is chosen so the highest throw's
 * arc just reaches the top of the stage, with every lower throw rising as
 * high as gravity says for its time in the air, as the original game scaled
 * its gravity to the pattern's highest throw.
 */
export function physicsBeatSeconds(highestThrow: number): number {
  const airtime = Math.max(highestThrow, 2) - HOLD_BEATS
  return Math.sqrt((8 * TOP_APEX_CM) / G) / airtime
}

/** The ball of `flight` at time `beat` (fractional beats since the first throw). */
export function ballPosition(flight: Flight, beat: number, beatSeconds: number): Point {
  const landed = flight.landBeat - HOLD_BEATS
  const to = handPoints(flight.landBeat)
  let point: Vec3
  if (beat < landed) {
    const seg: FlightSeg = {
      kind: 'flight',
      t0: flight.throwBeat,
      t1: landed,
      p0: handPoints(flight.throwBeat).thr,
      p1: to.cat,
    }
    point = sampleSeg(seg, beat, beatSeconds)
  } else {
    // Caught: carried from the catch to the next throw, then held there.
    point = lerp3(to.cat, to.thr, Math.min((beat - landed) / HOLD_BEATS, 1))
  }
  return { x: point[0], z: point[2] }
}

/** The figure to draw, from the animator's body model. */
export const FIGURE = {
  shoulders: BODY.shoulders.map((s) => ({ x: s[0], z: s[2] })),
  hips: BODY.hips.map((h) => ({ x: h[0], z: h[2] })),
  head: { x: 0, z: (BODY.chinZ + BODY.topZ) / 2, radius: (BODY.topZ - BODY.chinZ) / 2 },
  ankleZ: BODY.ankleZ,
}
