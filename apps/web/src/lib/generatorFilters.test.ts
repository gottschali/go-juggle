import { describe, expect, it } from 'vitest'
import {
  defaultGeneratorFilters,
  generatorFilterCount,
  generatorFilterSpec,
  generatorFilterSummary,
  parseGeneratorFilterSpec,
} from './generatorFilters'
import { HEIGHT_INCLUDE, HEIGHT_MUST } from './heightStates'

describe('generator filters', () => {
  it('counts nothing at the defaults, but still says what they narrow to', () => {
    expect(generatorFilterCount(defaultGeneratorFilters)).toBe(0)
    expect(generatorFilterSummary(defaultGeneratorFilters)).toEqual([
      'Prime only',
      'No repeats',
      'No sync',
      'Without 0, 2',
    ])
  })

  it('counts each option that differs from its default once', () => {
    const changed = {
      ...defaultGeneratorFilters,
      prime: 'include' as const,
      heights: { 0: HEIGHT_INCLUDE, 2: HEIGHT_INCLUDE, 11: HEIGHT_MUST },
      multiplex: '2',
    }
    expect(generatorFilterCount(changed)).toBe(3)
    expect(generatorFilterSummary(changed)).toEqual([
      'No repeats',
      'No sync',
      'With b',
      'Multiplex up to 2',
    ])
  })

  it('treats chips cycled back to include as unchanged', () => {
    const heights = { ...defaultGeneratorFilters.heights, 5: HEIGHT_INCLUDE }
    expect(generatorFilterCount({ ...defaultGeneratorFilters, heights })).toBe(0)
  })

  it('reads its own filter spec back, and defaults what a spec leaves out', () => {
    const modes = {
      prime: 'exclude',
      excited: 'only',
      orbit: 'include',
      repeated: 'only',
      sync: 'include',
    } as const
    expect(
      parseGeneratorFilterSpec(generatorFilterSpec({ ...defaultGeneratorFilters, ...modes })),
    ).toEqual(modes)
    expect(parseGeneratorFilterSpec('prime=include').repeated).toBe('exclude')
  })
})
