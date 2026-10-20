import { describe, expect, it } from 'vitest'
import { choreoFromEvents, eventsFromChoreo } from './eventChoreo'
import type { ChoreoEvent, ChoreoFn } from './types'

// Stand-ins for real presets (animator-core can't import animator-presets
// without a workspace cycle): a beat-independent cascade-like fn and a
// factory-like fn whose hand-0 event alternates with (beat/2) % 2.
const cascadeLike: ChoreoFn = (hand) => {
  const s = hand === 0 ? 1 : -1
  return {
    thr: [s * 7, 0, 100],
    cat: [s * 33, 0, 100],
    carryVia: [[s * 22, 0, 90]],
    emptyVia: [[s * 22, 0, 108]],
  }
}

const factoryLike: ChoreoFn = (hand, beat) => {
  if (hand === 0) {
    const x = (((beat / 2) % 2) + 2) % 2 === 0 ? 12 : 26
    return { thr: [x, 0, 103], cat: [x, 0, 101], carryVia: [[x, 0, 94]], emptyVia: [] }
  }
  return {
    thr: [-24, 0, 172],
    cat: [-26, 2, 114],
    carryVia: [[-4, 4, 96]],
    emptyVia: [[-30, 2, 140]],
  }
}

const throwBeats = (hand: number, upTo: number) =>
  Array.from({ length: upTo }, (_, i) => i).filter((b) => b % 2 === hand)

const expectEquivalent = (
  fn: ChoreoFn,
  doc: ReturnType<typeof eventsFromChoreo>,
  beats: number,
) => {
  const roundTripped = choreoFromEvents(doc)
  for (const hand of [0, 1]) {
    for (const b of throwBeats(hand, beats)) {
      expect(roundTripped(hand, b)).toEqual(fn(hand, b))
    }
  }
}

describe('eventsFromChoreo / choreoFromEvents', () => {
  it('round-trips a beat-independent fn (period 2, one slot per hand)', () => {
    const doc = eventsFromChoreo(cascadeLike, 2)
    expect(doc.period).toBe(2)
    expect(doc.events[0]).toHaveLength(1)
    expect(doc.events[1]).toHaveLength(1)
    expectEquivalent(cascadeLike, doc, 20)
  })

  it('round-trips a beat-dependent fn (period 4, two slots per hand)', () => {
    const doc = eventsFromChoreo(factoryLike, 4)
    expect(doc.period).toBe(4)
    expect(doc.events[0]).toHaveLength(2)
    expectEquivalent(factoryLike, doc, 40)
  })

  it('doubles an odd period so hand parity realigns', () => {
    const oddFn: ChoreoFn = (hand, beat) => ({
      thr: [((beat % 3) + 3) % 3, hand, 100],
      cat: [0, 0, 100],
      carryVia: [],
      emptyVia: [],
    })
    const doc = eventsFromChoreo(oddFn, 3)
    expect(doc.period).toBe(6)
    expectEquivalent(oddFn, doc, 30)
  })

  it('deep-copies events so edits cannot alias the source', () => {
    const shared: ChoreoEvent = {
      thr: [1, 2, 3],
      cat: [4, 5, 6],
      carryVia: [[7, 8, 9]],
      emptyVia: [],
    }
    const doc = eventsFromChoreo(() => shared, 2)
    doc.events[0][0].thr[0] = 99
    doc.events[0][0].carryVia[0][1] = 99
    expect(shared.thr).toEqual([1, 2, 3])
    expect(shared.carryVia[0]).toEqual([7, 8, 9])
  })
})
