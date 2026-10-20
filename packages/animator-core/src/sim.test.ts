import { describe, expect, it } from 'vitest'
import { buildSim } from './sim'
import { sampleTrack } from './curve'
import type { ChoreoEvent, ChoreoFn } from './types'

// Golden-frame check pinning buildSim + sampleTrack output, so any engine
// change to this math produces a reviewed diff instead of a silent drift.
// The broader checks are invariants.test.ts and animator-presets'
// golden.test.ts and matrix.test.ts.
const cascadeChoreo: ChoreoFn = (hand): ChoreoEvent => {
  const s = hand === 0 ? 1 : -1
  return {
    thr: [s * 7, 0, 100],
    cat: [s * 33, 0, 100],
    carryVia: [[s * 22, 0, 90]],
    emptyVia: [[s * 22, 0, 108]],
  }
}

describe('buildSim + sampleTrack (531, cascade-shaped choreo)', () => {
  const vals = [5, 3, 1]
  const { sim } = buildSim(vals, {
    dwellBeats: 1.3,
    choreo: cascadeChoreo,
    choreoPeriod: 2,
    tempo: 4,
  })

  it('decomposes into the expected orbit cycles', () => {
    expect(sim.cycles).toMatchSnapshot()
  })

  it('samples a stable hand and ball track over one loop', () => {
    const beatDur = 1 / 4 // tempo 4 beats/sec
    const { start, len } = sim.loop
    const samples = Array.from({ length: 8 }, (_, i) => {
      const tB = start + (i / 8) * len
      return {
        tB,
        hand0: sampleTrack(sim.handSegs[0], tB, beatDur),
        ball0: sampleTrack(sim.ballSegs[0], tB, beatDur),
      }
    })
    expect(samples).toMatchSnapshot()
  })
})

describe('buildSim warnings', () => {
  it('flags reach-budget violations from the choreo function', () => {
    const farChoreo: ChoreoFn = (hand) => {
      const s = hand === 0 ? 1 : -1
      return { thr: [s * 100, 0, 100], cat: [s * 100, 0, 100], carryVia: [], emptyVia: [] }
    }
    const { warnings } = buildSim([3], {
      dwellBeats: 1.3,
      choreo: farChoreo,
      choreoPeriod: 2,
      tempo: 4,
    })
    expect(warnings.some((w) => w.kind === 'reach')).toBe(true)
  })

  it('flags a clamped dwell when the incoming throw forces an earlier catch', () => {
    // height 1: the incoming throw's own flight duration (1 beat) is shorter
    // than the requested 1.3-beat dwell, so dwellAt clamps to inc - 0.25.
    const { warnings } = buildSim([1], {
      dwellBeats: 1.3,
      choreo: cascadeChoreo,
      choreoPeriod: 2,
      tempo: 4,
    })
    expect(warnings.some((w) => w.kind === 'dwell-clamped')).toBe(true)
  })

  it('flags prop collisions when balls occupy the same point', () => {
    const collideChoreo: ChoreoFn = () => ({
      thr: [0, 0, 100],
      cat: [0, 0, 100],
      carryVia: [[0, 0, 100]],
      emptyVia: [[0, 0, 100]],
    })
    const { warnings } = buildSim([3], {
      dwellBeats: 1.3,
      choreo: collideChoreo,
      choreoPeriod: 2,
      tempo: 4,
    })
    expect(warnings.some((w) => w.kind === 'collision')).toBe(true)
  })
})
