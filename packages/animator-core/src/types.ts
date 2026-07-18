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
}
export interface CarrySeg {
  t0: number
  t1: number
  kind: 'carry'
  pts: Vec3[]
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
