// JIF shape reference: docs/ANIMATOR_WORKPLAN.md M1 (passist src/lib/jif.mjs)
// and the fixtures under data/animator/fixtures/jif/. Optional fields mirror
// what real passist output actually varies on: 6x4.jif omits
// timeStretchFactor and spells the period as a top-level `period` (parseJif
// normalizes that into `repetition`), swinging_door.jif carries limb/prop
// permutations, holy_grail.jif has multiple jugglers.
export interface JifJuggler {
  name?: string
  // [x, y, z] in meters; parseJif expands passist's 2-element [x, z]
  // shorthand (height 0) to 3 elements.
  position: number[]
  lookAt: number[]
}

export interface JifLimb {
  juggler: number
  type: string
}

export interface JifProp {
  color: string
  type: string
}

export interface JifThrow {
  time: number
  duration: number
  from: number
  to: number
  label?: string
  prop?: number
}

export interface JifRepetition {
  period: number
  limbPermutation?: number[]
  propPermutation?: number[]
}

export interface Jif {
  meta?: { name?: string }
  highLevelDescription?: { type: string; description: string }
  jugglers: JifJuggler[]
  limbs: JifLimb[]
  props: JifProp[]
  throws: JifThrow[]
  timeStretchFactor?: number
  valid?: boolean
  repetition?: JifRepetition
}
