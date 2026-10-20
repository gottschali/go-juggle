import { describe, expect, it } from 'vitest'
import { orbitDecomposition } from './orbit'
import { buildSim } from './sim'
import {
  checkBallisticResidual,
  checkCarryVelocityMatch,
  checkContinuity,
  checkHandEqualsProp,
  checkHandSpeed,
  checkPropCollision,
  checkReachBudget,
  checkSeamlessLoop,
} from './invariants'
import type { ChoreoEvent, ChoreoFn } from './types'

// These pin down structural facts (orbit decomposition) hand-verified against the
// buildSim algorithm, plus the construction-guaranteed math properties of
// buildSim + curve.ts (continuity, ballistic residual, hand≡prop, seamless
// loop) that any future engine change must preserve.

describe('orbit decomposition -- known patterns', () => {
  // heights, expected orbit index-groups (order as walked from index 0..n-1),
  // expected ball count (= mean height, an invariant of any valid siteswap).
  const cases: { name: string; vals: number[]; cycles: number[][]; balls: number }[] = [
    { name: '3', vals: [3], cycles: [[0]], balls: 3 },
    { name: '42', vals: [4, 2], cycles: [[0], [1]], balls: 3 },
    { name: '441', vals: [4, 4, 1], cycles: [[0, 1, 2]], balls: 3 },
    { name: '531', vals: [5, 3, 1], cycles: [[0, 2], [1]], balls: 3 },
    { name: '51', vals: [5, 1], cycles: [[0, 1]], balls: 3 },
    { name: '504', vals: [5, 0, 4], cycles: [[0, 2]], balls: 3 },
    { name: '97531', vals: [9, 7, 5, 3, 1], cycles: [[0, 4], [1, 3], [2]], balls: 5 },
    {
      name: 'b97531',
      vals: [11, 9, 7, 5, 3, 1],
      cycles: [
        [0, 5],
        [1, 4],
        [2, 3],
      ],
      balls: 6,
    },
  ]

  it.each(cases)('$name decomposes into the expected orbits', ({ vals, cycles }) => {
    expect(orbitDecomposition(vals).cycles).toEqual(cycles)
  })

  it.each(cases)('$name ball count equals the mean throw height', ({ vals, balls }) => {
    expect(vals.reduce((a, b) => a + b, 0) / vals.length).toBe(balls)
  })
})

const cascadeChoreo: ChoreoFn = (hand): ChoreoEvent => {
  const s = hand === 0 ? 1 : -1
  return {
    thr: [s * 7, 0, 100],
    cat: [s * 33, 0, 100],
    carryVia: [[s * 22, 0, 90]],
    emptyVia: [[s * 22, 0, 108]],
  }
}

describe('buildSim construction invariants (cascade choreo, 531)', () => {
  const beatDur = 1 / 4 // tempo 4 beats/sec
  const { sim } = buildSim([5, 3, 1], {
    dwellBeats: 1.3,
    choreo: cascadeChoreo,
    choreoPeriod: 2,
    tempo: 4,
  })

  it('has C0 continuity on every ball and hand track', () => {
    const violations = [
      ...sim.ballSegs.flatMap((segs, i) => checkContinuity(segs, `ball${i}`)),
      ...checkContinuity(sim.handSegs[0], 'hand0'),
      ...checkContinuity(sim.handSegs[1], 'hand1'),
    ]
    expect(violations).toEqual([])
  })

  it("satisfies the ballistic residual z''=-g on every flight", () => {
    const violations = sim.ballSegs.flatMap((segs, i) =>
      checkBallisticResidual(segs, beatDur).map((v) => ({ ...v, detail: `ball${i}: ${v.detail}` })),
    )
    expect(violations).toEqual([])
  })

  it('keeps hand position identical to the prop it carries', () => {
    expect(checkHandEqualsProp(sim, beatDur)).toEqual([])
  })

  it('loops seamlessly', () => {
    expect(checkSeamlessLoop(sim, beatDur)).toEqual([])
  })

  it('stays within the reach budget and hand-speed bound', () => {
    expect(checkReachBudget(cascadeChoreo, 2)).toEqual([])
    expect(checkHandSpeed(sim, beatDur)).toEqual([])
  })

  it('joins carries to flights with matched velocities (C1)', () => {
    const violations = [
      ...sim.ballSegs.flatMap((segs) => checkCarryVelocityMatch(segs, beatDur)),
      ...checkCarryVelocityMatch(sim.handSegs[0], beatDur),
      ...checkCarryVelocityMatch(sim.handSegs[1], beatDur),
    ]
    expect(violations).toEqual([])
    // and the check actually exercised something: steady-state dwell
    // carries must have both flights attached
    const attached = sim.ballSegs
      .flat()
      .filter((s) => s.kind === 'carry' && s.flightIn && s.flightOut)
    expect(attached.length).toBeGreaterThan(0)
  })
})

describe('spatial violations say where the problem is', () => {
  it('reach: at the out-of-reach control point', () => {
    const far: ChoreoFn = (hand) => {
      const s = hand === 0 ? 1 : -1
      return { thr: [s * 7, 0, 100], cat: [s * 150, 0, 100], carryVia: [], emptyVia: [] }
    }
    const violations = checkReachBudget(far, 2)
    expect(violations.map((v) => v.pos)).toEqual([
      [150, 0, 100],
      [150, 0, 100],
      [-150, 0, 100],
      [-150, 0, 100],
    ])
  })

  it('collision: between the two props', () => {
    // Both hands throw and catch at the same point, so the props meet there.
    const onePoint: ChoreoFn = () => ({
      thr: [0, 0, 100],
      cat: [0, 0, 100],
      carryVia: [],
      emptyVia: [],
    })
    const { sim } = buildSim([3], { dwellBeats: 1.3, choreo: onePoint, choreoPeriod: 2, tempo: 4 })
    const violations = checkPropCollision(sim, 1 / 4)
    expect(violations.length).toBeGreaterThan(0)
    for (const { pos } of violations) {
      expect(pos?.[0]).toBeCloseTo(0, 6)
      expect(pos?.[1]).toBeCloseTo(0, 6)
    }
  })
})
