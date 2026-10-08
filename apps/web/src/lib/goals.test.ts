import { describe, expect, it } from 'vitest'
import { goalPresets, hasPreset } from './goals'

describe('goalPresets', () => {
  it('offers a flash and a qualify for a known prop count', () => {
    const presets = goalPresets(5)
    expect(presets.map((p) => [p.id, p.metric, p.target])).toEqual([
      ['flash', 'catches', 5],
      ['qualify', 'catches', 10],
      ['catches100', 'catches', 100],
      ['minute', 'duration', 60],
    ])
  })

  it('leaves the flash and qualify out without one', () => {
    expect(goalPresets(null).map((p) => p.id)).toEqual(['catches100', 'minute'])
  })

  it('recognises a goal the trick already has', () => {
    const [flash] = goalPresets(3)
    expect(hasPreset([{ metric: 'catches', stat: 'best', comparator: 'gte', target: 3 }], flash)).toBe(true)
    expect(hasPreset([{ metric: 'catches', stat: 'mean', comparator: 'gte', target: 3 }], flash)).toBe(false)
  })
})
