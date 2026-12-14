import { describe, expect, it } from 'vitest'
import type { Goal, TrickRate } from '../api/types'
import {
  goalAchievedOn,
  goalCurrent,
  goalPresets,
  hasPreset,
  presetReached,
  recordPresets,
  relevantRecord,
  sortGoals,
} from './goals'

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
    expect(hasPreset([{ metric: 'catches', stat: 'best', target: 3 }], flash)).toBe(true)
    expect(hasPreset([{ metric: 'catches', stat: 'mean', target: 3 }], flash)).toBe(false)
  })

  it('knows which presets the logs already reached', () => {
    const stats = [
      { metric: 'catches' as const, best: 250 },
      { metric: 'duration' as const, best: 40 },
    ]
    const reached = goalPresets(3)
      .filter((p) => presetReached(stats, p))
      .map((p) => p.id)
    expect(reached).toEqual(['flash', 'qualify', 'catches100'])
    const rate = { catchesPerMinute: 220, minSeconds: 10 } as TrickRate
    expect(presetReached(stats, goalPresets(3)[3], rate)).toBe(true)
    expect(presetReached(stats, goalPresets(3)[3])).toBe(false)
    expect(presetReached([], goalPresets(3)[0])).toBe(false)
  })
})

describe('goalCurrent', () => {
  const goal = (fields: Partial<Goal>): Goal =>
    ({
      metric: 'catches',
      stat: 'best',
      target: 100,
      current: 57,
      estimated: false,
      ...fields,
    }) as Goal

  it('reads a counted value as it is', () => {
    expect(goalCurrent(goal({}))).toBe('57')
    expect(goalCurrent(goal({ metric: 'duration', current: 65 }))).toBe('1m 05s')
  })

  it('marks a value read through the conversion with a tilde', () => {
    expect(goalCurrent(goal({ estimated: true, current: 240 }))).toBe('~240')
  })

  it('has nothing to show without logs, or for a custom goal', () => {
    expect(goalCurrent(goal({ current: null }))).toBeNull()
    expect(goalCurrent(goal({ metric: null, stat: null, target: null }))).toBeNull()
  })
})

describe('sortGoals', () => {
  const goal = (name: string, progress: number) => ({
    trick: { name, siteswap: null },
    progress,
    achieved: progress >= 1,
  })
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

  it('orders by when each was achieved, most recent first and the open ones last', () => {
    const achieved = [
      { ...goal('753', 1), achievedOn: '2026-02-01T10:00:00Z' },
      { ...goal('5', 0.4), achievedOn: null },
      { ...goal('441', 1), achievedAt: '2026-03-05T10:00:00Z' },
      { ...goal('97531', 1), achievedOn: '2026-01-09T10:00:00Z' },
    ]
    expect(names(sortGoals(achieved, 'achieved'))).toEqual(['441', '753', '97531', '5'])
  })
})

describe('goalAchievedOn', () => {
  it('prefers the date the logs met the goal over the hand-made tick', () => {
    expect(
      goalAchievedOn({ achievedOn: '2026-02-01T10:00:00Z', achievedAt: '2026-03-01T10:00:00Z' }),
    ).toBe('2026-02-01T10:00:00Z')
    expect(goalAchievedOn({ achievedAt: '2026-03-01T10:00:00Z' })).toBe('2026-03-01T10:00:00Z')
    expect(goalAchievedOn({})).toBeNull()
  })
})

describe('recordPresets', () => {
  it('offers the median, the upper quartile and the record', () => {
    const presets = recordPresets({ metric: 'catches', median: 230, p75: 900, best: 8300 })
    expect(presets.map((p) => p.label)).toEqual([
      'Typical (230 c.)',
      'Strong (900 c.)',
      'Record (8300 c.)',
    ])
  })

  it('shows steps that share a number once, under the higher name', () => {
    const presets = recordPresets({ metric: 'duration', median: 60, p75: 90, best: 90 })
    expect(presets.map((p) => p.label)).toEqual(['Typical (1m 00s)', 'Record (1m 30s)'])
  })
})

describe('relevantRecord', () => {
  const records = [
    { metric: 'catches' as const, jugglers: 167 },
    { metric: 'duration' as const, jugglers: 146 },
  ]

  it('takes the unit most jugglers use for a trick with no logs', () => {
    expect(relevantRecord(records, [])?.metric).toBe('catches')
  })

  it('takes the unit the trick was last practiced in', () => {
    const stats = [
      { metric: 'catches' as const, lastPracticedAt: '2026-01-01T00:00:00Z' },
      { metric: 'duration' as const, lastPracticedAt: '2026-02-01T00:00:00Z' },
    ]
    expect(relevantRecord(records, stats)?.metric).toBe('duration')
    expect(relevantRecord(records, stats.slice(0, 1))?.metric).toBe('catches')
  })
})
