import { describe, expect, it } from 'vitest'
import { buildSim } from './sim'
import { sampleTrack } from './curve'
import type { ChoreoEvent, ChoreoFn } from './types'

// Golden-frame check pinning buildSim + sampleTrack output, captured right
// after the M2 package split (docs/ANIMATOR_WORKPLAN.md) so any future
// engine change to this math produces a reviewed diff instead of a silent
// drift. Not the full M3 invariant/oracle suite -- just proof this move
// didn't change behavior.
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
  const sim = buildSim(vals, { dwellBeats: 1.3, choreo: cascadeChoreo, choreoPeriod: 2 })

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
