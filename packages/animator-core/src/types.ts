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
  // Prop orientation channel: full rotations about `axis` over this
  // flight. buildSim fills it from spinTurnsForHeight (end-over-end about
  // the lateral axis); renderers that don't draw oriented props ignore it.
  spin?: { axis: Vec3; turns: number }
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
  flightIn?: FlightSeg
  flightOut?: FlightSeg
  // Multiplex *typing*: ball ids held during this carry. Hand dwell
  // carries get exactly one entry today and empty-hand segments get [];
  // the array shape is the contract real multiplex support fills later.
  props?: number[]
}
export type Segment = FlightSeg | CarrySeg

export interface Ball {
  id: number
  orbit: number
}

/**
 * What buildSim animates: a pattern as plain numbers, so animator-core needs
 * no siteswap model. Today one solo juggler, one throw a beat, the hands
 * taking turns (right on even beats); the siteswap engine's ladder is where
 * the facts come from (animator-react's adapter).
 */
export interface SimInput {
  /** The pattern's length in beats. */
  period: number
  /** Beats until every prop and hand is back where it started: what the loop repeats over. */
  fullPeriod: number
  /** The throws of beats 0 to period-1; a beat with no throw is a rest. */
  throws: SimThrow[]
}

export interface SimThrow {
  beat: number
  /** Beats until it lands. */
  height: number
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
}

export interface Preset {
  label: string
  period: number
  note?: string
  auto?: { pattern?: string; dwell?: number; tempo?: number }
  fn: ChoreoFn
}
