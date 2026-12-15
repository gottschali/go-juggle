import { describe, expect, it } from 'vitest'
import { buildSim, sampleTrack, type Vec3 } from '@gojuggle/animator-core'
import { specFor } from './library'
import { PRESETS } from './presets'
import { ALL_PATTERNS, PRESET_PATTERNS } from './testPatterns'

// Golden frames: positions on a fixed time grid for every preset on
// PRESET_PATTERNS, and every test pattern on the cascade, snapshotted. A
// diff here means the motion changed, which should be intentional and
// reviewed. One representative dwell/tempo per combo: matrix.test.ts sweeps
// dwell/tempo against the invariants, so goldens only pin the curve shape. Positions are rounded to the millimeter and written
// one line per sample, which keeps the snapshot small; the invariants catch
// anything finer.
const SAMPLES = 8
const dwellBeats = 1.3
const beatDur = 1 / 4 // tempo 4 beats/sec

// A position in cm, to the millimeter.
const fmt = (p: Vec3) => p.map((c) => (Math.round(c * 10) / 10 || 0).toFixed(1)).join(',')

describe('golden frames', () => {
  const combos = [
    ...Object.keys(PRESETS).flatMap((presetName) =>
      PRESET_PATTERNS.map((patternName) => [patternName, presetName] as const),
    ),
    ...Object.keys(ALL_PATTERNS)
      .filter((p) => !(PRESET_PATTERNS as readonly string[]).includes(p))
      .map((patternName) => [patternName, 'cascade'] as const),
  ]
  for (const [patternName, presetName] of combos) {
    const vals = ALL_PATTERNS[patternName]
    it(`${patternName} x ${presetName}`, () => {
      const { sim } = buildSim(vals, {
        dwellBeats,
        spec: specFor(vals, { preset: presetName }),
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
})
