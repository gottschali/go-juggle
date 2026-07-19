import { describe, expect, it } from 'vitest'
import { buildSim, sampleTrack } from '@gojuggle/animator-core'
import { PRESETS } from './presets'

// docs/ANIMATOR_WORKPLAN.md M3 item 4: golden frames. sample(t) on a fixed
// t-grid for every (pattern x preset) combo, snapshotted as JSON -- a diff
// here means an *intentional* engine change (M4's velocity-matched tangent
// work is expected to produce exactly one reviewed diff). One representative
// dwell/tempo per combo: matrix.test.ts already sweeps dwell/tempo against
// the invariant suite, so goldens don't need to repeat that sweep, just pin
// the actual curve shape.
const PATTERNS: Record<string, number[]> = {
  '3': [3],
  '42': [4, 2],
  '441': [4, 4, 1],
  '531': [5, 3, 1],
  '51': [5, 1],
  '504': [5, 0, 4],
  '97531': [9, 7, 5, 3, 1],
  b97531: [11, 9, 7, 5, 3, 1],
}
const dwellBeats = 1.3
const beatDur = 1 / 4 // tempo 4 beats/sec

describe('golden frames', () => {
  for (const [patternName, vals] of Object.entries(PATTERNS)) {
    for (const [presetName, preset] of Object.entries(PRESETS)) {
      it(`${patternName} x ${presetName}`, () => {
        const { sim } = buildSim(vals, { dwellBeats, choreo: preset.fn, choreoPeriod: preset.period, tempo: 4 })
        const { start, len } = sim.loop
        const samples = Array.from({ length: 8 }, (_, i) => {
          const tB = start + (i / 8) * len
          return {
            tB,
            hand0: sampleTrack(sim.handSegs[0], tB, beatDur),
            hand1: sampleTrack(sim.handSegs[1], tB, beatDur),
            balls: sim.ballSegs.map((segs) => sampleTrack(segs, tB, beatDur)),
          }
        })
        expect(samples).toMatchSnapshot()
      })
    }
  }
})
