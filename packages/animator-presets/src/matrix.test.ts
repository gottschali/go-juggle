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
import { PRESETS } from './presets'

// Table-driven matrix. Curated patterns (heights, not notation strings --
// siteswap parsing lives only in Go, see packages/README.md) x every preset
// x dwell x tempo, running the full invariant set from
// @gojuggle/animator-core plus the reach/hand-speed budgets. Deterministic,
// no property-testing library. Walk/locomotion is excluded --
// it's an ad-hoc view, not tested API surface.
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
// The supported dwell range's ends, and Juggling Lab's default in between.
const DWELLS = [DWELL_BEATS.min, 1.3, DWELL_BEATS.max]
const TEMPOS = [2.8, 4]

const combos = Object.entries(PATTERNS).flatMap(([patternName, vals]) =>
  Object.entries(PRESETS).flatMap(([presetName, preset]) =>
    DWELLS.flatMap((dwellBeats) =>
      TEMPOS.map((tempo) => ({ patternName, vals, presetName, preset, dwellBeats, tempo })),
    ),
  ),
)

// Structural invariants are guarantees of buildSim + curve.ts's construction
// (continuity, ballistic residual, hand≡prop, seamless loop) and must hold
// for *any* choreo function, tuned or not.
describe(`structural invariants (${combos.length} combos)`, () => {
  it.each(combos)(
    '$patternName x $presetName (dwell=$dwellBeats, tempo=$tempo)',
    ({ vals, preset, dwellBeats, tempo }) => {
      const beatDur = 1 / tempo
      const { sim } = buildSim(vals, {
        dwellBeats,
        choreo: preset.fn,
        choreoPeriod: preset.period,
        tempo,
      })
      const violations = [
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
      expect(violations).toEqual([])
    },
  )
})

// Reach/hand-speed are preset-*quality* budgets, not construction
// guarantees, so presets can be exempt -- each for a reason:
// - `factory` drags a ball overhead and across the body (hand1's carryVia
//   reaches the far side at z~176), beyond one arm's reach by design.
// - The other exemptions are Juggling Lab layouts with wide or high hand
//   positions, tuned for their own pattern (3, or `auto.pattern`): on some of
//   the swept patterns, dwells and tempos they exceed the reach or hand-speed
//   budget.
// Every other preset, including new ones, has to stay within budget.
const UNBUDGETED_PRESETS = new Set([
  'factory',
  'arches',
  'bostonmess',
  'burkes4',
  'halfmess',
  'machine',
  'windmill',
])
const budgetCombos = combos.filter(({ presetName }) => !UNBUDGETED_PRESETS.has(presetName))

describe(`reach + hand-speed budgets (${budgetCombos.length} combos)`, () => {
  it.each(budgetCombos)(
    '$patternName x $presetName (dwell=$dwellBeats, tempo=$tempo)',
    ({ vals, preset, dwellBeats, tempo }) => {
      const beatDur = 1 / tempo
      const { sim } = buildSim(vals, {
        dwellBeats,
        choreo: preset.fn,
        choreoPeriod: preset.period,
        tempo,
      })
      const violations = [
        ...checkReachBudget(preset.fn, preset.period),
        ...checkHandSpeed(sim, beatDur),
      ]
      expect(violations).toEqual([])
    },
  )
})
