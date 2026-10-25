import { describe, expect, it } from 'vitest'
import type { TrickPattern } from '../api/types'
import { pattern } from './examplePatterns'
import { HEIGHT_EXCLUDE, HEIGHT_MUST } from './heightStates'
import {
  emptyPatternFilter,
  emptyPeriodFilter,
  MAX_PERIOD,
  matchesFilterMode,
  patternFilterCount,
  patternMatcher,
  type PatternFilter,
} from './patternFilter'

const keeps = (filter: Partial<PatternFilter>, p: TrickPattern) =>
  patternMatcher({ ...emptyPatternFilter, ...filter })(p)

describe('matchesFilterMode', () => {
  it('reads include as no filter, only and exclude as the fact and its absence', () => {
    expect(matchesFilterMode(false, 'include')).toBe(true)
    expect(matchesFilterMode(true, 'only')).toBe(true)
    expect(matchesFilterMode(false, 'only')).toBe(false)
    expect(matchesFilterMode(true, 'exclude')).toBe(false)
  })
})

describe('patternMatcher', () => {
  it('keeps everything, even no pattern at all, without a filter', () => {
    expect(patternMatcher(emptyPatternFilter)(undefined)).toBe(true)
  })

  it('drops a trick without a pattern once any filter is on', () => {
    expect(patternMatcher({ ...emptyPatternFilter, modes: { prime: 'only' } })(undefined)).toBe(
      false,
    )
  })

  it('filters the kinds, async being not sync', () => {
    const sync = pattern({ isSync: true })
    expect(keeps({ modes: { async: 'only' } }, sync)).toBe(false)
    expect(keeps({ modes: { sync: 'only' } }, sync)).toBe(true)
    expect(keeps({ modes: { multiplex: 'exclude' } }, pattern({ isMultiplex: true }))).toBe(false)
    expect(keeps({ modes: { passing: 'only' } }, pattern())).toBe(false)
  })

  it('filters a period range, open at the top', () => {
    const long = pattern({ period: MAX_PERIOD + 3 })
    expect(keeps({ period: { ...emptyPeriodFilter, range: [2, MAX_PERIOD] } }, long)).toBe(true)
    expect(keeps({ period: { ...emptyPeriodFilter, range: [2, MAX_PERIOD - 1] } }, long)).toBe(
      false,
    )
    expect(keeps({ period: { ...emptyPeriodFilter, range: [2, MAX_PERIOD] } }, pattern())).toBe(
      false,
    )
  })

  it('filters specific periods, and even or odd ones', () => {
    const values = { ...emptyPeriodFilter, mode: 'values' as const, values: [3, 5] }
    expect(keeps({ period: values }, pattern({ period: 5 }))).toBe(true)
    expect(keeps({ period: values }, pattern({ period: 4 }))).toBe(false)
    const even = { ...emptyPeriodFilter, parity: 'even' as const }
    expect(keeps({ period: even }, pattern({ period: 4 }))).toBe(true)
    expect(keeps({ period: even }, pattern({ period: 3 }))).toBe(false)
    expect(keeps({ period: { ...values, parity: 'even' } }, pattern({ period: 3 }))).toBe(false)
  })

  it('keeps every throw in the height range, the top open', () => {
    const p = pattern({ heights: [1, 3, 5], maxHeight: 5 })
    expect(keeps({ heightRange: [0, 5] }, p)).toBe(true)
    expect(keeps({ heightRange: [0, 4] }, p)).toBe(false)
    expect(keeps({ heightRange: [2, 20] }, p)).toBe(false)
    expect(keeps({ heightRange: [1, 20] }, pattern({ heights: [1, 25], maxHeight: 25 }))).toBe(true)
  })

  it('compares the multiplex size', () => {
    const mux = pattern({ isMultiplex: true, multiplex: 2 })
    expect(keeps({ multiplex: { op: '<=', value: 1 } }, mux)).toBe(false)
    expect(keeps({ multiplex: { op: '>=', value: 2 } }, mux)).toBe(true)
    expect(keeps({ multiplex: { op: '=', value: 1 } }, pattern())).toBe(true)
  })

  it('filters the throw heights, for any kind of pattern', () => {
    const sync = pattern({ isSync: true, heights: [2, 4] })
    expect(keeps({ heights: { 4: HEIGHT_MUST } }, sync)).toBe(true)
    expect(keeps({ heights: { 2: HEIGHT_EXCLUDE } }, sync)).toBe(false)
    expect(keeps({ heights: { 4: HEIGHT_MUST, 5: HEIGHT_MUST } }, sync)).toBe(false)
  })

  it('checks custom conditions over any field, flags as 1 and 0', () => {
    const p = pattern({ orbits: ['51', '3', '51'], isScramblable: false })
    expect(keeps({ custom: [{ field: 'orbits', op: '=', value: 2 }] }, p)).toBe(true)
    expect(keeps({ custom: [{ field: 'scramblable', op: '=', value: 1 }] }, p)).toBe(false)
    expect(
      keeps(
        {
          custom: [
            { field: 'orbits', op: '>', value: 1 },
            { field: 'catchesPerMinute', op: '<', value: 100 },
          ],
        },
        p,
      ),
    ).toBe(false)
  })
})

describe('patternFilterCount', () => {
  it('counts each narrowing filter once, the height chips together', () => {
    expect(patternFilterCount(emptyPatternFilter)).toBe(0)
    expect(
      patternFilterCount({
        modes: { prime: 'only', sync: 'include', multiplex: 'exclude' },
        period: { ...emptyPeriodFilter, parity: 'odd' },
        heightRange: [0, 7],
        multiplex: { op: '<=', value: 1 },
        heights: { 3: HEIGHT_EXCLUDE, 5: HEIGHT_MUST },
        custom: [{ field: 'orbits', op: '=', value: 1 }],
      }),
    ).toBe(7)
  })
})
