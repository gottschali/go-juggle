import { describe, expect, it } from 'vitest'
import {
  buildSim,
  checkBallisticResidual,
  checkCarryVelocityMatch,
  checkContinuity,
  checkHandEqualsProp,
  checkHandSpeed,
  checkReachBudget,
  checkSeamlessLoop,
  DWELL_BEATS,
} from '@gojuggle/animator-core'
import { specFor } from './library'
import { PRESETS } from './presets'
import { ALL_PATTERNS, PRESET_PATTERNS } from './testPatterns'

// The invariants of @gojuggle/animator-core and the reach and hand-speed
// budgets, on two sweeps that between them reach every preset and every
// pattern without taking their product:
// - every preset on PRESET_PATTERNS, at the supported dwell range's ends
//   (where hands move fastest and holds are shortest);
// - every test pattern on the cascade, at both ends and Juggling Lab's
//   default dwell, at a slow and a fast tempo.
// Patterns are heights, not notation strings: siteswap parsing lives only
// in Go, see packages/README.md.
const DWELLS = [DWELL_BEATS.min, DWELL_BEATS.max]

const combos = [
  ...Object.keys(PRESETS).flatMap((presetName) =>
    PRESET_PATTERNS.flatMap((patternName) =>
      DWELLS.map((dwellBeats) => ({ patternName, presetName, dwellBeats, tempo: 4 })),
    ),
  ),
  ...Object.keys(ALL_PATTERNS).flatMap((patternName) =>
    [...DWELLS, 1.3].flatMap((dwellBeats) =>
      [2.8, 4].map((tempo) => ({ patternName, presetName: 'cascade', dwellBeats, tempo })),
    ),
  ),
]

// Factory's overhead drag intentionally exceeds arm reach. Juggling Lab
// layouts target specific patterns and can exceed reach or speed limits on
// others. For example, burkes targets 423 and its high handoff is too fast
// for a 1 at long dwell. New presets must meet both budgets.
const UNBUDGETED_PRESETS = new Set([
  'factory',
  'arches',
  'bostonmess',
  'burkes',
  'burkes4',
  'halfmess',
  'lukesshuffle',
  'machine',
  'oyoy',
  'windmill',
  'yoyo',
])

describe(`invariants and budgets (${combos.length} combos)`, () => {
  it.each(combos)(
    '$patternName x $presetName (dwell=$dwellBeats, tempo=$tempo)',
    ({ patternName, presetName, dwellBeats, tempo }) => {
      const vals = ALL_PATTERNS[patternName]
      const beatDur = 1 / tempo
      const spec = specFor(vals, { preset: presetName })
      const { sim } = buildSim(vals, { dwellBeats, spec, tempo })
      // Guarantees of buildSim and curve.ts's construction: they hold for
      // any choreography, tuned or not.
      const structural = [
        ...sim.ballSegs.flatMap((segs, i) => checkContinuity(segs, `ball${i}`)),
        ...checkContinuity(sim.handSegs[0], 'hand0'),
        ...checkContinuity(sim.handSegs[1], 'hand1'),
        ...sim.ballSegs.flatMap((segs) => checkBallisticResidual(segs, beatDur)),
        ...sim.ballSegs.flatMap((segs) => checkCarryVelocityMatch(segs, beatDur)),
        ...checkCarryVelocityMatch(sim.handSegs[0], beatDur),
        ...checkCarryVelocityMatch(sim.handSegs[1], beatDur),
        ...checkHandEqualsProp(sim, beatDur),
        ...checkSeamlessLoop(sim, beatDur),
      ]
      expect(structural).toEqual([])
      if (UNBUDGETED_PRESETS.has(presetName)) return
      expect([...checkReachBudget(spec), ...checkHandSpeed(sim, beatDur)]).toEqual([])
    },
  )
})
