import type { EventChoreo } from '@gojuggle/animator-core'
import { describe, expect, it } from 'vitest'
import { choreoToJlHands, jlHandsToChoreo } from './jlChoreo'
import { parseJlHands, serializeJlHands } from './jlHands'

// choreoToJlHands is the documented inverse of jlHandsToChoreo. The contract:
// converting a doc to a hands= table and reading it back (through the textual
// serialize/parse round-trip too) reproduces every ChoreoEvent the engine
// would query -- i.e. jlHandsToChoreo(choreoToJlHands(doc)) agrees with doc on
// every (hand, beat) buildSim uses (beat % 2 === hand).

// A period-4, per-hand-asymmetric doc with multiple carry/empty vias -- the
// general case (entries alternate hands, so asymmetry survives the round trip).
const doc: EventChoreo = {
  period: 4,
  events: [
    [
      { thr: [7, 0, 100], cat: [33, 1, 101], carryVia: [[22, 0, 90]], emptyVia: [[22, 0, 108]] },
      { thr: [12, 0, 103], cat: [26, 0, 99], carryVia: [[19, 0, 94], [20, 0, 96]], emptyVia: [] },
    ],
    [
      { thr: [-9, 0, 105], cat: [-31, 2, 100], carryVia: [], emptyVia: [[-20, 0, 110]] },
      { thr: [-15, 0, 175], cat: [-15, 0, 175], carryVia: [[-15, 0, 170]], emptyVia: [[-15, 0, 160]] },
    ],
  ],
}

const near = (a: readonly number[], b: readonly number[]) => {
  expect(a.length).toBe(b.length)
  a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 6))
}

describe('choreoToJlHands', () => {
  it('round-trips a doc through jlHandsToChoreo on every queried (hand, beat)', () => {
    const { fn } = jlHandsToChoreo(choreoToJlHands(doc)[0].beats)
    for (let beat = 0; beat < doc.period; beat++) {
      const hand = beat % 2
      const slot = Math.floor((beat - hand) / 2)
      const want = doc.events[hand][slot]
      const got = fn(hand, beat)
      near(got.thr, want.thr)
      near(got.cat, want.cat)
      expect(got.carryVia.length).toBe(want.carryVia.length)
      got.carryVia.forEach((v, i) => near(v, want.carryVia[i]))
      expect(got.emptyVia.length).toBe(want.emptyVia.length)
      got.emptyVia.forEach((v, i) => near(v, want.emptyVia[i]))
    }
  })

  it('survives the textual serialize -> parse round trip', () => {
    const text = serializeJlHands(choreoToJlHands(doc))
    const { fn } = jlHandsToChoreo(parseJlHands(text)[0].beats)
    for (let beat = 0; beat < doc.period; beat++) {
      const hand = beat % 2
      const slot = Math.floor((beat - hand) / 2)
      near(fn(hand, beat).thr, doc.events[hand][slot].thr)
      near(fn(hand, beat).cat, doc.events[hand][slot].cat)
    }
  })
})
