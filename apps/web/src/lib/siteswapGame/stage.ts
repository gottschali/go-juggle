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

/** How far below the line from catch to throw the hand scoops, in cm. */
const DWELL_DIP_CM = 14

/**
 * The hand's carry from a catch to the next throw: a half circle below the
 * straight line between them, as in a real scoop, `progress` 0 to 1 along it.
 */
function dwellPoint(cat: Vec3, thr: Vec3, progress: number): Vec3 {
  const p = lerp3(cat, thr, progress)
  return [p[0], p[1], p[2] - DWELL_DIP_CM * Math.sin(Math.PI * progress)]
}

/**
 * Where a hand is at `beat`, for drawing it. It throws every other beat; after
 * a throw it travels back out to its next catch, then carries the ball in
 * to the throw over the last HOLD_BEATS before it.
 */
export function handPosition(hand: number, beat: number): Point {
  // The beat of its last throw, kept an exact integer: the preset reads it as a beat number.
  const thrownAt = Math.floor((beat - hand) / 2) * 2 + hand
  const sinceThrow = beat - thrownAt
  const out = 2 - HOLD_BEATS
  const throwPoint = handPoints(thrownAt).thr
  const catchPoint = handPoints(thrownAt + 2).cat
  const point =
    sinceThrow < out
      ? lerp3(throwPoint, catchPoint, sinceThrow / out)
      : dwellPoint(catchPoint, handPoints(thrownAt + 2).thr, (sinceThrow - out) / HOLD_BEATS)
  return { x: point[0], z: point[2] }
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
    // Caught: carried from the catch to the next throw along the hand's scoop, then held there.
    point = dwellPoint(to.cat, to.thr, Math.min((beat - landed) / HOLD_BEATS, 1))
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
