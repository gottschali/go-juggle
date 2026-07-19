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
} from '@gojuggle/animator-core'
import { PRESETS } from './presets'

// docs/ANIMATOR_WORKPLAN.md M3 item 2: table-driven matrix. Curated patterns
// (heights, not notation strings -- this package doesn't own a siteswap
// parser, see packages/CLAUDE.md) x every preset x dwell x tempo, running
// the full invariant set from @gojuggle/animator-core plus the reach/
// hand-speed budgets. Deterministic, no property-testing library (plain
// vitest per the workplan's rev-2 decision). Walk/locomotion is excluded --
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
const DWELLS = [0.6, 1.3, 1.9]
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
// for *any* choreo function, tuned or not -- this is what M4's tangent work
// must keep green.
describe(`structural invariants (${combos.length} combos)`, () => {
  it.each(combos)(
    '$patternName x $presetName (dwell=$dwellBeats, tempo=$tempo)',
    ({ vals, preset, dwellBeats, tempo }) => {
      const beatDur = 1 / tempo
      const { sim } = buildSim(vals, { dwellBeats, choreo: preset.fn, choreoPeriod: preset.period, tempo })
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
// guarantees -- they only make sense for presets meant to run generally.
// `factory` is explicitly single-pattern (auto: pattern '42'), so it's only
// budget-checked at its own auto config. `millsmess` is documented in
// presets.ts as "untuned keyframe table ... not correct MM form" -- at low
// dwell its carry via-points force >20m/s hand speed, a known/expected
// consequence of the untuned table, not a regression to chase down here;
// M4 (JL-derived tables) replaces it. Excluding it from the hard budget
// keeps this suite honest about what's actually tuned today.
const BUDGETED_PRESETS = new Set(['cascade', 'reverse', 'statue'])
const budgetCombos = combos.filter(({ presetName }) => BUDGETED_PRESETS.has(presetName))
// factory is single-pattern; its auto dwell (1.6) isn't in DWELLS, so add
// its one designed config explicitly rather than sweeping the full matrix.
budgetCombos.push({
  patternName: '42',
  vals: PATTERNS['42'],
  presetName: 'factory',
  preset: PRESETS.factory,
  dwellBeats: 1.6,
  tempo: 2.8,
})

describe(`reach + hand-speed budgets (${budgetCombos.length} combos)`, () => {
  it.each(budgetCombos)(
    '$patternName x $presetName (dwell=$dwellBeats, tempo=$tempo)',
    ({ vals, preset, dwellBeats, tempo }) => {
      const beatDur = 1 / tempo
      const { sim } = buildSim(vals, { dwellBeats, choreo: preset.fn, choreoPeriod: preset.period, tempo })
      const violations = [...checkReachBudget(preset.fn, preset.period), ...checkHandSpeed(sim, beatDur)]
      expect(violations).toEqual([])
    },
  )
})
