import { describe, expect, it } from 'vitest'
import { specFromChoreo } from './choreoDoc'
import { buildSim, type ThrowStyles } from './sim'
import { HAND_POSES } from './pose'
import type { CarrySeg, ChoreoEvent, ChoreoFn, SimInput } from './index'

// The cascade's hands, the right one claw catching and throwing inverted.
const choreo: ChoreoFn = (hand): ChoreoEvent => {
  const s = hand === 0 ? 1 : -1
  return {
    thr: [s * 7, 0, 100],
    cat: [s * 33, 0, 100],
    carryVia: [],
    emptyVia: [[s * 22, 0, 108]],
    ...(hand === 0 && { catchPose: 'claw' as const, throwPose: 'inverted' as const }),
  }
}

const cascade: SimInput = {
  period: 1,
  fullPeriod: 6,
  throws: [0, 1, 2, 3, 4, 5].map((beat) => ({
    beat,
    hand: beat % 2,
    index: 0,
    height: 3,
    to: (beat + 1) % 2,
    prop: beat % 3,
    orbit: 0,
  })),
}

/** The right and left hands' poses holding a prop: from the catch to the throw. */
function poses(styles?: ThrowStyles) {
  const { sim } = buildSim(cascade, {
    dwellBeats: 1.3,
    spec: specFromChoreo(cascade, choreo, 2, styles),
    tempo: 4,
  })
  const dwell = (hand: number) =>
    sim.handSegs[hand].find((s): s is CarrySeg => s.kind === 'carry' && !!s.props?.length)!.pose!
  return [dwell(0), dwell(1)]
}

describe("a choreography slot's poses", () => {
  it('are how its hand catches and throws', () => {
    const [right, left] = poses()
    expect(right.from).toEqual(HAND_POSES.claw)
    expect(right.to).toEqual(HAND_POSES.inverted)
    expect(left.from).toEqual(HAND_POSES.normal)
    expect(left.to).toEqual(HAND_POSES.normal)
  })

  it("give way to the trick's own styles", () => {
    const [right, left] = poses({ catch: 'penguin' })
    expect(right.from).toEqual(HAND_POSES.penguin)
    expect(right.to).toEqual(HAND_POSES.inverted)
    expect(left.from).toEqual(HAND_POSES.penguin)
  })
})

describe("a choreography slot's dwell", () => {
  it("is how long its hand holds, the animation's for the others", () => {
    const own: ChoreoFn = (hand, beat) => ({
      ...choreo(hand, beat),
      ...(hand === 0 && { dwell: 0.8 }),
    })
    const { sim } = buildSim(cascade, {
      dwellBeats: 1.3,
      spec: specFromChoreo(cascade, own, 2),
      tempo: 4,
    })
    const held = sim.handSegs.map((segs) => {
      const s = segs.find((s): s is CarrySeg => s.kind === 'carry' && !!s.props?.length)!
      return s.t1 - s.t0
    })
    expect(held[0]).toBeCloseTo(0.8)
    expect(held[1]).toBeCloseTo(1.3)
  })
})
