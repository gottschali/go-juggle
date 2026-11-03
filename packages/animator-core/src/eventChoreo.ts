import { lcm } from './math'
import type { ChoreoEvent, ChoreoFn, Vec3 } from './types'

// EventChoreo: the editable/serializable form of a choreography, so a
// preset and an editor document share one format. A ChoreoFn is opaque code; this is the same
// information as plain data so the choreography editor can show and move the
// control points, then hand buildSim an equivalent fn via choreoFromEvents.
//
// buildSim only ever queries a ChoreoFn at (hand, beat) with
// beat % 2 === hand (sim.ts' choreoBeat: a hand's n-th throw is asked about
// beat 2n + hand, async or sync), so a fn with
// choreoPeriod `period` has exactly lcm(period, 2) / 2 distinct events per
// hand. `events[hand][slot]` covers the beat class
// beat ≡ hand + 2 * slot (mod period); `period` here is always the even
// effective period, doubled from an odd choreoPeriod if needed.
export interface EventChoreo {
  period: number
  events: ChoreoEvent[][]
}

const cloneVec = (v: Vec3): Vec3 => [v[0], v[1], v[2]]
const cloneEvent = (e: ChoreoEvent): ChoreoEvent => ({
  thr: cloneVec(e.thr),
  cat: cloneVec(e.cat),
  carryVia: e.carryVia.map(cloneVec),
  emptyVia: e.emptyVia.map(cloneVec),
})

/**
 * Samples a ChoreoFn into an EventChoreo document. Events are deep-copied so
 * editing the document never mutates whatever the fn returns (presets return
 * fresh literals today, but that's not part of the ChoreoFn contract).
 */
export function eventsFromChoreo(fn: ChoreoFn, period: number): EventChoreo {
  const P = lcm(Math.max(1, Math.round(period)), 2)
  const events = [0, 1].map((hand) =>
    Array.from({ length: P / 2 }, (_, slot) => cloneEvent(fn(hand, hand + 2 * slot))),
  )
  return { period: P, events }
}

/**
 * Wraps an EventChoreo document back into a ChoreoFn for buildSim. Inverse
 * of eventsFromChoreo on every (hand, beat) pair buildSim actually queries
 * (beat % 2 === hand); other beats fall back to the hand's nearest slot.
 */
export function choreoFromEvents(doc: EventChoreo): ChoreoFn {
  const P = doc.period
  return (hand, beat) => {
    const slots = doc.events[hand]
    const slot = Math.floor(((((beat - hand) % P) + P) % P) / 2) % slots.length
    return slots[slot]
  }
}
