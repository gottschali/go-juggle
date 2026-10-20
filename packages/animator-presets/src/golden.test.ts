import { describe, expect, it } from 'vitest'
import { buildSim, sampleTrack, type Vec3 } from '@gojuggle/animator-core'
import { PRESETS } from './presets'

// Golden frames: positions on a fixed time grid for every (pattern x preset)
// combo, snapshotted -- a diff here means the motion changed, which should
// be intentional and reviewed. One representative dwell/tempo per combo:
// matrix.test.ts sweeps dwell/tempo against the invariants, so goldens only
// pin the curve shape. Positions are rounded to the millimeter and written
// one line per sample, which keeps the snapshot small; the invariants catch
// anything finer.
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
const SAMPLES = 8
const dwellBeats = 1.3
const beatDur = 1 / 4 // tempo 4 beats/sec

// A position in cm, to the millimeter.
const fmt = (p: Vec3) => p.map((c) => (Math.round(c * 10) / 10 || 0).toFixed(1)).join(',')

describe('golden frames', () => {
  for (const [patternName, vals] of Object.entries(PATTERNS)) {
    for (const [presetName, preset] of Object.entries(PRESETS)) {
      it(`${patternName} x ${presetName}`, () => {
        const { sim } = buildSim(vals, {
          dwellBeats,
          choreo: preset.fn,
          choreoPeriod: preset.period,
          tempo: 4,
        })
        const { start, len } = sim.loop
        const samples = Array.from({ length: SAMPLES }, (_, i) => {
          const tB = start + (i / SAMPLES) * len
          const hands = [0, 1].map((h) => fmt(sampleTrack(sim.handSegs[h], tB, beatDur))).join(' ')
          const balls = sim.ballSegs.map((segs) => fmt(sampleTrack(segs, tB, beatDur))).join(' ')
          return `t=${tB.toFixed(2)} hands ${hands} balls ${balls}`
        })
        expect(samples).toMatchSnapshot()
      })
    }
  }
})
