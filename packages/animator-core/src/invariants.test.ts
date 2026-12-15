import { describe, expect, it } from 'vitest'
import { specFromChoreo } from './choreoDoc'
import { ARM_CROSS_SHIFT, buildSim, PART_FLIGHTS_CM } from './sim'
import { CASCADE_3, P531 } from './testInputs'
import {
  ARM_CLEARANCE_CM,
  checkArmClearance,
  checkBallisticResidual,
  checkCarryVelocityMatch,
  checkContinuity,
  checkHandEqualsProp,
  checkHandSpeed,
  checkPropCollision,
  checkReachBudget,
  checkHandJumps,
  checkSeamlessLoop,
} from './invariants'
import type { ChoreoEvent, ChoreoFn, Sim, Vec3 } from './types'

// These pin down the construction-guaranteed math properties of
// buildSim + curve.ts (continuity, ballistic residual, hand≡prop, seamless
// loop) that any future engine change must preserve.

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
  const { sim } = buildSim(P531, {
    dwellBeats: 1.3,
    spec: specFromChoreo(P531, cascadeChoreo, 2),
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
    expect(checkReachBudget(specFromChoreo(P531, cascadeChoreo, 2))).toEqual([])
    expect(checkHandSpeed(sim, beatDur)).toEqual([])
  })

  it('keeps the arms clear of each other', () => {
    expect(checkArmClearance(sim, beatDur)).toEqual([])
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
    // each point once, however often the pattern repeats it
    const violations = checkReachBudget(specFromChoreo(CASCADE_3, far, 2))
    expect(violations.map((v) => v.pos)).toEqual([
      [150, 0, 100],
      [-150, 0, 100],
    ])
  })

  it('jump: once a stretch, where the hand moves fastest', () => {
    // every other slot the right hand, empty, darts across the body and back
    const jumpy: ChoreoFn = (hand, beat) => {
      const e = cascadeChoreo(hand, beat)
      return hand === 0 && beat % 4 === 2 ? { ...e, emptyVia: [[-80, 0, 100]] } : e
    }
    const { sim } = buildSim(CASCADE_3, {
      dwellBeats: 1.3,
      spec: specFromChoreo(CASCADE_3, jumpy, 4),
      tempo: 4,
    })
    const jumps = checkHandJumps(sim, 1 / 4)
    expect(jumps.length).toBeGreaterThan(0)
    expect(jumps.every((j) => j.kind === 'jump' && j.detail.startsWith('hand0'))).toBe(true)
    const { sim: calm } = buildSim(CASCADE_3, {
      dwellBeats: 1.3,
      spec: specFromChoreo(CASCADE_3, cascadeChoreo, 2),
      tempo: 4,
    })
    expect(checkHandJumps(calm, 1 / 4)).toEqual([])
  })

  it('collision: between the two props', () => {
    // Both hands throw and catch at the same point, so the props meet there.
    const onePoint: ChoreoFn = () => ({
      thr: [0, 0, 100],
      cat: [0, 0, 100],
      carryVia: [],
      emptyVia: [],
    })
    const { sim } = buildSim(CASCADE_3, {
      dwellBeats: 1.3,
      spec: specFromChoreo(CASCADE_3, onePoint, 2),
      tempo: 4,
    })
    const violations = checkPropCollision(sim, 1 / 4)
    expect(violations.length).toBeGreaterThan(0)
    // there, give or take the depth that parts flights meeting in the air
    for (const { pos } of violations) {
      expect(pos?.[0]).toBeCloseTo(0, 6)
      expect(Math.abs(pos![1])).toBeLessThanOrEqual(PART_FLIGHTS_CM)
    }
  })

  // Hands held still where the test puts them, over a two-beat cycle.
  const stillHands = (right: Vec3, left: Vec3, arm?: [number, number]): Sim => ({
    balls: [],
    ballSegs: [],
    handSegs: [
      [
        {
          t0: 0,
          t1: 10,
          kind: 'carry',
          pts: [right],
          props: [],
          ...(arm && { arm: [arm[0], arm[0]] }),
        },
      ],
      [
        {
          t0: 0,
          t1: 10,
          kind: 'carry',
          pts: [left],
          props: [],
          ...(arm && { arm: [arm[1], arm[1]] }),
        },
      ],
    ],
    loop: { start: 0, len: 2, end: 10 },
    pathLen: 2,
  })

  it('arms: between the forearms where they cross', () => {
    // Crossed arms as a hands= table of Juggling Lab has them: each hand on
    // the other's side, both at one height and depth, so the forearms lie
    // level across each other.
    const violations = checkArmClearance(stillHands([-20, 0, 100], [20, 0, 100]), 1 / 4)
    expect(violations).toHaveLength(1)
    const [v] = violations
    expect(v.kind).toBe('arms')
    expect(Number(/([\d.]+)cm apart/.exec(v.detail)?.[1])).toBeLessThan(ARM_CLEARANCE_CM)
    // in front of the chest, in the middle, about the hands' height
    expect(v.pos![0]).toBeCloseTo(0, 0)
    expect(v.pos![1]).toBeLessThan(0)
    expect(Math.abs(v.pos![2] - 100)).toBeLessThan(15)
  })

  it('arms: clear with one arm over the other', () => {
    // the same hands moved as buildSim moves them, the right arm over
    const over: Vec3 = [-20, ARM_CROSS_SHIFT[1], 100 + ARM_CROSS_SHIFT[2]]
    const under: Vec3 = [20, -ARM_CROSS_SHIFT[1], 100 - ARM_CROSS_SHIFT[2]]
    expect(checkArmClearance(stillHands(over, under, [1, -1]), 1 / 4)).toEqual([])
  })
})
