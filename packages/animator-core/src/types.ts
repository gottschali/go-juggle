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
  // Prop orientation channel (M4): full rotations about `axis` over this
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
  // Multiplex *typing* (M4): ball ids held during this carry. Hand dwell
  // carries get exactly one entry today and empty-hand segments get [];
  // the array shape is the contract real multiplex support fills later.
  props?: number[]
}
export type Segment = FlightSeg | CarrySeg

export interface Ball {
  id: number
  orbit: number
}

export interface Sim {
  balls: Ball[]
  ballSegs: Segment[][]
  handSegs: [Segment[], Segment[]]
  cycles: number[][]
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
