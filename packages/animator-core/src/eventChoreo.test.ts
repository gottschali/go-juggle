import { describe, expect, it } from 'vitest'
import {
  choreoFromEvents,
  eventsFromChoreo,
  expandChoreo,
  mirroredFrom,
  simplifyChoreo,
  type EventChoreo,
} from './eventChoreo'
import type { ChoreoEvent, ChoreoFn, Vec3 } from './types'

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

describe('editing helpers', () => {
  const doc: EventChoreo = {
    period: 2,
    events: [
      [{ thr: [7, 0, 100], cat: [33, 0, 100], carryVia: [[20, 0, 90]], emptyVia: [] }],
      [{ thr: [-7, 0, 100], cat: [-33, 0, 100], carryVia: [], emptyVia: [] }],
    ],
  }

  it('mirror one hand onto the other: a point, or the whole way a via is on', () => {
    const moved = {
      ...doc,
      events: [[{ ...doc.events[0][0], thr: [9, 2, 104] as Vec3 }], doc.events[1]],
    }
    expect(
      mirroredFrom(moved, { hand: 0, slot: 0, kind: 'thr', index: 0 }).events[1][0].thr,
    ).toEqual([-9, 2, 104])
    const via = mirroredFrom(doc, { hand: 0, slot: 0, kind: 'carryVia', index: 0 })
    expect(via.events[1][0].carryVia).toEqual([[-20, 0, 90]])
    expect(via.events[0]).toEqual(doc.events[0])
  })

  it('give every event of a longer cycle a slot of its own, the same movement', () => {
    const six = expandChoreo(doc, 3)
    expect(six.period).toBe(6)
    expect(six.events[0]).toHaveLength(3)
    expect(six.events[0][2]).toEqual(doc.events[0][0])
    expect(expandChoreo(doc, 2)).toBe(doc)
  })

  it('simplify: drop vias on the line between their neighbours, round to the grid', () => {
    const wobbly: EventChoreo = {
      period: 2,
      events: [
        [
          {
            thr: [7.3, 0, 100.4],
            cat: [33, 0, 100],
            // a point that bends the way, then one halfway on the line to the throw
            carryVia: [
              [20, 0, 80],
              [13.5, 0.3, 90],
            ],
            emptyVia: [],
          },
        ],
        [{ thr: [-7, 0, 100], cat: [-33, 0, 100], carryVia: [], emptyVia: [] }],
      ],
    }
    const s = simplifyChoreo(wobbly)
    expect(s.events[0][0].carryVia).toEqual([[20, 0, 80]])
    expect(s.events[0][0].thr).toEqual([7, 0, 100])
  })
})
