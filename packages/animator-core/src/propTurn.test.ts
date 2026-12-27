import { describe, expect, it } from 'vitest'
import { playLap, propMotion, propTurn, PROP_TURNING } from './propTurn'
import { specFromChoreo } from './choreoDoc'
import { segmentAt } from './curve'
import { PROP_SPINS, type Spin } from './spin'
import { buildSim } from './sim'
import { P531 } from './testInputs'
import type { ChoreoFn, Vec3 } from './types'
import { qRotate } from './vec'

const choreo: ChoreoFn = (hand) => {
  const s = hand === 0 ? 1 : -1
  return {
    thr: [s * 7, 0, 100],
    cat: [s * 33, 0, 100],
    carryVia: [[s * 22, 0, 90]],
    emptyVia: [[s * 22, 0, 108]],
  }
}
const { sim } = buildSim(P531, {
  dwellBeats: 1.2,
  tempo: 3,
  spec: specFromChoreo(P531, choreo, 2),
})
const { loop } = sim
/** Which way a club's body, or a ring's face, points. */
const pointing = (m: ReturnType<typeof propMotion>, t: number): Vec3 =>
  qRotate(propTurn(m, segmentAt(sim.ballSegs[0], t), t), [0, 0, 1])

describe('playLap', () => {
  const halfs: Spin = { ...PROP_SPINS.club.normal, turns: 0.5 }
  const motion = () => propMotion(PROP_TURNING.club, halfs, sim.ballSegs[0], loop)

  it('has one that ends a loop by its other end play the next the other way round', () => {
    // an odd number of half turns in a loop
    const m = motion()
    expect(m.swaps).toBe(true)
    const [first, last] = [loop.start + 1e-6, loop.start + loop.len - 1e-6]
    const at = (lap: number, t: number) => {
      playLap(m, lap)
      return pointing(m, t)
    }
    for (const lap of [0, 1, 2])
      at(lap, last).forEach((v, a) => expect(at(lap + 1, first)[a]).toBeCloseTo(v, 2))
    at(0, first).forEach((v, a) => expect(at(2, first)[a]).toBeCloseTo(v))
    expect(at(1, first)[1]).toBeCloseTo(-at(0, first)[1], 1)
  })

  it('carries on where it was when worked out again, as for a new color', () => {
    const [before, after] = [motion(), motion()]
    playLap(before, 1)
    playLap(after, 1)
    for (let t = loop.start; t < loop.start + loop.len; t += 0.1)
      expect(pointing(after, t)).toEqual(pointing(before, t))
  })

  it('leaves whole turns the same in every lap', () => {
    const m = propMotion(PROP_TURNING.club, null, sim.ballSegs[0], loop)
    playLap(m, 1)
    expect(m.swapped).toBe(false)
  })
})
