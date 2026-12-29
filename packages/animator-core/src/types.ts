import type { HandPose, HandStyle } from './pose'

export type Vec3 = [number, number, number]

/**
 * A hand's slot in a choreography: where it catches and throws, its way
 * between them holding the prop (carryVia) and empty (emptyVia), and how it
 * is held for the catch and the throw. The poses go with the positions, so
 * a preset that makes a chop or an inverted pass on a slot makes it on any
 * siteswap. A trick's own styles (ThrowStyles) take precedence over them.
 */
export interface ChoreoEvent {
  thr: Vec3
  cat: Vec3
  carryVia: Vec3[]
  emptyVia: Vec3[]
  /**
   * When the hand passes each via, as a fraction of its part's time (the
   * hold from catch to throw, the empty way from throw to the next catch):
   * one per via, rising, between 0 and 1. Left out, or not fitting, the
   * points' spacing times them (viaTimes).
   */
  carryT?: number[]
  emptyT?: number[]
  /** How long before its throw the hand catches, in the pattern's beats; the animation's dwell unless set. */
  dwell?: number
  /** How the hand catches on this slot, normal unless set. */
  catchPose?: HandStyle
  /** How the hand throws on this slot, normal unless set. */
  throwPose?: HandStyle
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
  // The hand that threw it (0 right, 1 left): a renderer mirrors a prop's
  // spin and release pose by it.
  hand?: number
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
  // The hand holding the prop on a prop's own track (0 right, 1 left).
  hand?: number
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
  // On an empty hand's way from a throw to its next catch: the flight it
  // threw at the start and the one it catches at the end. The hand leaves
  // the throw still moving the way the prop left and comes into the catch
  // moving the way the prop arrives (sampled like a dwell carry, its
  // handles damped the same way), instead of stopping at either.
  thrownAtStart?: FlightSeg
  caughtAtEnd?: FlightSeg
  // Props held during this carry: one for a dwell, several for a
  // multiplex, none for an empty-hand segment.
  props?: number[]
  // Where each of those props sits relative to the hand (cm), parallel to
  // `props`: a multiplex holds its props stacked or side by side (MultiplexStyle). The hand's own path
  // is the one the first of them follows, less its offset.
  offsets?: Vec3[]
  // Where those props sit at the segment's end, when that differs from
  // `offsets`: a held prop (a 2) moves within the hand as the hand's next
  // throw has it in a multiplex. The props go from one to the other evenly
  // over the segment's time.
  offsetsTo?: Vec3[]
  // Added to the path in proportion to the time through the segment, none
  // at its start and all of it at its end: how a held prop's track follows
  // its move within the hand (offsetsTo).
  drift?: Vec3
  // Whether `drift` and the move from `offsets` to `offsetsTo` start and end
  // at rest (smoothstep) rather than evenly: a stacked multiplex standing up
  // in the palm during its dwell, which must not change the props' speed
  // where they join their flights.
  ease?: true
  // The hand's pose at this segment's start and end, a hand's own (see
  // pose.ts): its catch and its throw for a dwell, its last throw and its
  // next catch for an empty-hand segment.
  // `grip` is how far the fingers close around the held props (0 for none).
  pose?: { from: HandPose; to: HandPose; grip: number }
  // How far the hand's arm is over the other (up to 1) or under it (down to
  // -1) at this segment's start and end, where the arms cross (buildSim's
  // armCrossing); none where they don't. The hand's path is already moved
  // for it; the pose lifts or tucks the elbow by it.
  arm?: [number, number]
  // When each point of `pts` is passed, as a fraction of the segment's time
  // (0 for the first, 1 for the last, rising): the path is timed by them
  // instead of by the distances between the points. Set where a point
  // follows something that moves (a prop, the other hand), which the hand
  // has to be beside when it is.
  times?: number[]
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
   * Throws made once, on the beats before 0, that lead into the pattern: an
   * excited pattern's entry. A start (start.ts) begins with them; the loop
   * is the same with and without.
   */
  entry?: SimThrow[]
  /** The props that are thrown to the juggler during the entry, not held from the start. */
  arrives?: SimArrival[]
  /** How many of the pattern's beats pass a second at a sim beat, where the entry changes its tempo; from beat 0 on it is buildSim's. */
  tempoAt?: (beat: number) => number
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
  /**
   * Written with a T (2T): tossed and caught again. Without it, a throw
   * back into its own hand at that hand's next throw (a 2) is held, not
   * thrown.
   */
  tossed?: boolean
}

/** A prop that is thrown to the juggler. */
export interface SimArrival {
  prop: number
  /** The beat the juggler first throws it on, and the hand that catches and throws it. */
  beat: number
  hand: number
  /** Where it comes from, and for how many beats it flies. */
  from: Vec3
  height: number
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
  /** The input's: its tempo at each sim beat, where it isn't the same throughout. */
  tempoAt?: (beat: number) => number
}

export interface Preset {
  label: string
  period: number
  note?: string
  auto?: { pattern?: string; dwell?: number; tempo?: number }
  fn: ChoreoFn
}
