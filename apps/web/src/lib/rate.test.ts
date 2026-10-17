import { describe, expect, it } from 'vitest'
import type { TrickRate } from '../api/types'
import {
  estimateLabel,
  estimatedCatches,
  estimatedSeconds,
  formatRate,
  hasRate,
  rateSourceLabel,
} from './rate'

const rate = (fields: Partial<TrickRate> = {}): TrickRate => ({
  catchesPerMinute: 160,
  source: 'pattern',
  pattern: 160,
  runs: null,
  runsMeasured: 0,
  manual: null,
  minSeconds: 10,
  minEstimateSeconds: 60,
  ...fields,
})

describe('hasRate', () => {
  it('needs a rate above zero', () => {
    expect(hasRate(rate())).toBe(true)
    expect(hasRate(rate({ catchesPerMinute: null, source: 'none' }))).toBe(false)
    expect(hasRate(undefined)).toBe(false)
  })
})

describe('estimatedCatches', () => {
  it('converts a run at the rate', () => {
    expect(estimatedCatches(60, rate())).toBe(160)
    expect(estimatedCatches(90, rate())).toBe(240)
  })

  it('rounds to a whole catch', () => {
    expect(estimatedCatches(65, rate())).toBe(173)
  })

  it('leaves a run under the floor alone', () => {
    expect(estimatedCatches(9, rate())).toBeNull()
  })

  it('needs a rate', () => {
    expect(estimatedCatches(60, rate({ catchesPerMinute: null }))).toBeNull()
  })
})

describe('estimatedSeconds', () => {
  it('converts back, and round trips', () => {
    expect(estimatedSeconds(160, rate())).toBe(60)
    expect(estimatedCatches(estimatedSeconds(320, rate())!, rate())).toBe(320)
  })

  it('leaves a count that works out under the floor alone', () => {
    expect(estimatedSeconds(20, rate())).toBeNull()
  })
})

describe('estimateLabel', () => {
  it('shows a catch count only from a minute up', () => {
    expect(estimateLabel('duration', 59, rate())).toBeNull()
    expect(estimateLabel('duration', 60, rate())).toBe('~ 160 catches')
    expect(estimateLabel('duration', 150, rate())).toBe('~ 400 catches')
  })

  it('shows a duration for a catch count', () => {
    expect(estimateLabel('catches', 320, rate())).toBe('~ 2m 00s')
    expect(estimateLabel('catches', 20, rate())).toBeNull()
  })

  it('says nothing without a rate', () => {
    expect(estimateLabel('duration', 120, rate({ catchesPerMinute: null }))).toBeNull()
  })
})

describe('formatRate', () => {
  it('rounds to a whole catch a minute', () => {
    expect(formatRate(247.9)).toBe('248 catches/min')
  })
})

describe('rateSourceLabel', () => {
  it('names where the rate came from', () => {
    expect(rateSourceLabel(rate())).toBe('the pattern')
    expect(rateSourceLabel(rate({ source: 'manual' }))).toBe('your own setting')
    expect(rateSourceLabel(rate({ source: 'runs', runsMeasured: 1 }))).toBe(
      'one run of yours timed and counted',
    )
    expect(rateSourceLabel(rate({ source: 'runs', runsMeasured: 4 }))).toBe(
      '4 runs of yours timed and counted',
    )
    expect(rateSourceLabel(rate({ source: 'none', catchesPerMinute: null }))).toBe(
      'nothing to go on',
    )
  })
})
