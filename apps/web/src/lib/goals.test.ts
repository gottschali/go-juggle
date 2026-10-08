import { describe, expect, it } from 'vitest'
import { goalPresets, hasPreset, sortGoals } from './goals'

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

describe('sortGoals', () => {
  const goal = (name: string, progress: number) => ({ trick: { name, siteswap: null }, progress, achieved: progress >= 1 })
  const goals = [goal('753', 0.2), goal('441', 1), goal('97531', 0.8), goal('5', 0)]
  const names = (gs: typeof goals) => gs.map((g) => g.trick.name)

  it('puts open goals first, closest to done at the top', () => {
    expect(names(sortGoals(goals, 'progress'))).toEqual(['97531', '753', '5', '441'])
  })

  it('orders by completion, achieved included', () => {
    expect(names(sortGoals(goals, 'completion'))).toEqual(['441', '97531', '753', '5'])
  })

  it('orders by trick name, numbers by value', () => {
    expect(names(sortGoals(goals, 'name'))).toEqual(['5', '441', '753', '97531'])
  })

  it('keeps the given order for added', () => {
    expect(names(sortGoals(goals, 'added'))).toEqual(['753', '441', '97531', '5'])
  })
})
