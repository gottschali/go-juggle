import type { HandPose } from './pose'

export type Vec3 = [number, number, number]

export interface ChoreoEvent {
  thr: Vec3
  cat: Vec3
  carryVia: Vec3[]
  emptyVia: Vec3[]
}
export type ChoreoFn = (hand: number, beat: number) => ChoreoEvent

export interface FlightSeg {
  t0: number
  t1: number
  kind: 'flight'
  p0: Vec3
  p1: Vec3
  // The throw's height in the pattern's beats (a polyrhythm's grid height
  // over its unit): what a renderer reads a prop's spin from.
  height: number
  // Extra displacement (cm) at the flight's peak, none at either end: the
  // flight leans out by bow * 4u(1-u). A multiplex's props are thrown at
  // slightly different angles, so they fan out in the air.
  bow?: Vec3
}
export interface CarrySeg {
  t0: number
  t1: number
  kind: 'carry'
  pts: Vec3[]
  // Adjacent flights (shared refs into the same track's segments), set by
  // buildSim on dwell carries: the flight that lands at this carry's catch
  // (flightIn) and the one launched by its throw (flightOut). When present,
  // the carry is sampled with velocity-matched end tangents (C1 joins,
  // gunswap dt/3 scale, passist reach damping -- see curve.ts); absent
  // (empty-hand paths, sim-boundary carries) it stays a plain Catmull-Rom.
  // A hand holding several props (multiplex) carries them all along the
  // flights of the first, so they ride the same path.
  flightIn?: FlightSeg
  flightOut?: FlightSeg
  // Props held during this carry: one for a dwell, several for a
  // multiplex, none for an empty-hand segment.
  props?: number[]
  // Where each of those props sits relative to the hand (cm), parallel to
  // `props`: a multiplex holds its props stacked or side by side (MultiplexStyle). The hand's own path
  // is the one the first of them follows, less its offset.
  offsets?: Vec3[]
  // The hand's pose at this segment's start and end, a hand's own (see
  // pose.ts): its catch and its throw for a dwell, its last throw and its
  // next catch for an empty-hand segment.
  // `grip` is how far the fingers close around the held props (0 for none).
  pose?: { from: HandPose; to: HandPose; grip: number }
}
export type Segment = FlightSeg | CarrySeg

export interface Ball {
  id: number
  orbit: number
}

/**
 * What buildSim animates: a pattern as plain numbers, so animator-core needs
 * no siteswap model. One solo juggler with two hands, a throw a beat (async)
 * or both hands every other beat (sync), a hand throwing several props at
 * once (multiplex). The siteswap engine's ladder is where the facts come
 * from (animator-react's adapter).
 */
export interface SimInput {
  /** The pattern's length in beats. */
  period: number
  /**
   * Beats until every prop is back in the place it started, hands included:
   * what the loop repeats over. The throws repeat with it.
   */
  fullPeriod: number
  /** Every throw of beats 0 to fullPeriod-1; a beat with none is a rest. */
  throws: SimThrow[]
  /**
   * How many of these beats a beat of the pattern takes: 1, or more for a
   * polyrhythm, whose hands throw on a finer grid. Tempo and dwell are in
   * the pattern's beats.
   */
  unit?: number
}

export interface SimThrow {
  beat: number
  /** The hand that throws it: 0 right, 1 left. */
  hand: number
  /** Which of the hand's throws on that beat it is, for a multiplex. */
  index: number
  /** Beats until it lands. */
  height: number
  /** The hand that catches it, and throws it on at the beat it lands. */
  to: number
  /** Which prop it is: the same prop's throws follow each other. */
  prop: number
  /** The site orbit of the throw, which colours the ball. */
  orbit: number
}

export interface Sim {
  balls: Ball[]
  ballSegs: Segment[][]
  handSegs: [Segment[], Segment[]]
  // `end` is the last beat up to which the steady-state (post-warmup, pre-cutoff)
  // window is valid -- start + len <= end always, so callers checking looped
  // periodicity across more than one `len` can stay within [start, end].
  loop: { start: number; len: number; end: number }
  /**
   * Sim beats until the hands' paths repeat: their rhythm and the
   * choreography's slots, without the props, which can take longer.
   */
  pathLen: number
  /** The input's unit: sim beats a beat of the pattern takes, 1 if unset. */
  unit?: number
}

export interface Preset {
  label: string
  period: number
  note?: string
  auto?: { pattern?: string; dwell?: number; tempo?: number }
  fn: ChoreoFn
}
