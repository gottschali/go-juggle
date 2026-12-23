import { describe, expect, it } from 'vitest'
import { specFromChoreo } from './choreoDoc'
import { buildSim } from './sim'
import { checkContinuity, checkHandEqualsProp } from './invariants'
import type { CarrySeg, ChoreoEvent, ChoreoFn, SimInput } from './index'

const choreo: ChoreoFn = (hand): ChoreoEvent => {
  const s = hand === 0 ? 1 : -1
  return {
    thr: [s * 7, 0, 100],
    cat: [s * 33, 0, 100],
    carryVia: [[s * 22, 0, 90]],
    emptyVia: [[s * 22, 0, 108]],
  }
}

/** 42 over its full period: the right hand throws the 4s, the left its 2. */
const fortyTwo = (tossed: boolean): SimInput => ({
  period: 2,
  fullPeriod: 4,
  throws: [
    { beat: 0, hand: 0, index: 0, height: 4, to: 0, prop: 0, orbit: 0 },
    { beat: 1, hand: 1, index: 0, height: 2, to: 1, prop: 1, orbit: 1, tossed },
    { beat: 2, hand: 0, index: 0, height: 4, to: 0, prop: 2, orbit: 0 },
    { beat: 3, hand: 1, index: 0, height: 2, to: 1, prop: 1, orbit: 1, tossed },
  ],
})

const build = (input: SimInput) =>
  buildSim(input, { dwellBeats: 1.3, spec: specFromChoreo(input, choreo, 2), tempo: 4 }).sim

describe('a 2', () => {
  it('is held: the prop rides in the hand between its throws, with no flight', () => {
    const sim = build(fortyTwo(false))
    expect(sim.ballSegs[1].every((s) => s.kind === 'carry')).toBe(true)
    // the left hand's way between two throws carries the prop
    const between = sim.handSegs[1].filter(
      (s): s is CarrySeg => s.kind === 'carry' && Number.isInteger(s.t0),
    )
    expect(between.length).toBeGreaterThan(0)
    for (const s of between) expect(s.props).toEqual([1])
    expect(checkHandEqualsProp(sim, 1 / 4)).toEqual([])
    expect(checkContinuity(sim.ballSegs[1], 'ball1')).toEqual([])
  })

  it('written 2T is tossed: it flies, and the hand goes on empty', () => {
    const sim = build(fortyTwo(true))
    expect(sim.ballSegs[1].some((s) => s.kind === 'flight' && s.height === 2)).toBe(true)
    const between = sim.handSegs[1].filter(
      (s): s is CarrySeg => s.kind === 'carry' && Number.isInteger(s.t0),
    )
    for (const s of between) expect(s.props).toEqual([])
  })

  it('a 4 back into its own hand past a 0 is thrown (504)', () => {
    // 504 over its full period of 18 beats, as the engine's ladder has it
    const rows = [
      [0, 0, 5, 1, 0],
      [2, 0, 4, 0, 1],
      [3, 1, 5, 0, 2],
      [5, 1, 4, 1, 0],
      [6, 0, 5, 1, 1],
      [8, 0, 4, 0, 2],
      [9, 1, 5, 0, 0],
      [11, 1, 4, 1, 1],
      [12, 0, 5, 1, 2],
      [14, 0, 4, 0, 0],
      [15, 1, 5, 0, 1],
      [17, 1, 4, 1, 2],
    ]
    const sim = build({
      period: 3,
      fullPeriod: 18,
      throws: rows.map(([beat, hand, height, to, prop]) => {
        return { beat, hand, index: 0, height, to, prop, orbit: 0 }
      }),
    })
    expect(sim.ballSegs.flat().some((s) => s.kind === 'flight' && s.height === 4)).toBe(true)
  })
})
