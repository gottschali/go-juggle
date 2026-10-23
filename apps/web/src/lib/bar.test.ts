import { describe, expect, it } from 'vitest'
import type { Bar } from '../api/types'
import {
  barExact,
  barPresets,
  barSummary,
  canRing,
  entryProgress,
  entryShare,
  entryState,
  isLimit,
} from './bar'

const bar = (fields: Partial<Bar>): Bar => ({
  metric: 'catches',
  stat: 'best',
  comparator: 'gte',
  target: 50,
  ...fields,
})

describe('barSummary', () => {
  it('reads a target as what it asks for', () => {
    expect(barSummary(bar({}))).toBe('50 catches')
    expect(barSummary(bar({ stat: 'mean', target: 42.5 }))).toBe('42.5 catches on average')
    expect(barSummary(bar({ stat: 'total', target: 250 }))).toBe('250 catches in total')
    expect(barSummary(bar({ metric: 'duration', target: 60 }))).toBe('1m 00s')
    expect(barSummary(bar({ metric: 'duration', stat: 'total', target: 600 }))).toBe(
      '10m 00s in total',
    )
  })

  it('counts attempts rather than the metric', () => {
    expect(barSummary(bar({ stat: 'count', target: 10 }))).toBe('10 attempts')
    expect(barSummary(bar({ stat: 'count', target: 1 }))).toBe('1 attempt')
    expect(barSummary(bar({ metric: 'duration', stat: 'count', target: 10 }))).toBe(
      '10 timed attempts',
    )
  })

  it('reads a limit as a budget', () => {
    expect(
      barSummary(bar({ metric: 'duration', stat: 'total', comparator: 'lte', target: 900 })),
    ).toBe('at most 15m 00s in total')
  })

  it('names the hand when it counts one only', () => {
    expect(barSummary(bar({ side: 'left' }))).toBe('50 catches, left')
  })
})

describe('barExact', () => {
  it('writes the stored comparison, the way a goal reads', () => {
    expect(barExact(bar({}))).toBe('best ≥ 50 catches')
    expect(
      barExact(bar({ metric: 'duration', stat: 'total', comparator: 'lte', target: 900 })),
    ).toBe('total ≤ 15m 00s')
  })
})

describe('the two kinds of bar', () => {
  it('tells a limit from a target', () => {
    expect(isLimit(bar({}))).toBe(false)
    expect(isLimit(bar({ comparator: 'lte' }))).toBe(true)
  })

  it('only lets a total duration ring, as the server requires', () => {
    expect(canRing(bar({ metric: 'duration', stat: 'total' }))).toBe(true)
    expect(canRing(bar({ metric: 'duration', stat: 'best' }))).toBe(false)
    expect(canRing(bar({ metric: 'catches', stat: 'total' }))).toBe(false)
  })
})

describe('entryProgress', () => {
  it('reads the session against the bar', () => {
    expect(entryProgress({ bar: bar({}), achieved: 32 })).toBe('32 of 50 catches')
    expect(
      entryProgress({
        bar: bar({ metric: 'duration', stat: 'total', target: 600 }),
        achieved: 450,
      }),
    ).toBe('7m 30s of 10m 00s')
    expect(entryProgress({ bar: bar({ stat: 'count', target: 10 }), achieved: 4 })).toBe('4 of 10')
  })

  it('has nothing to say without a bar', () => {
    expect(entryProgress({ bar: null, achieved: 32 })).toBeNull()
    expect(entryProgress({ bar: bar({}), achieved: null })).toBeNull()
  })
})

describe('entryShare', () => {
  it('is the share of the bar, capped at one', () => {
    expect(entryShare({ bar: bar({}), achieved: 25 })).toBe(0.5)
    expect(entryShare({ bar: bar({}), achieved: 100 })).toBe(1)
    expect(entryShare({ bar: null, achieved: 25 })).toBeNull()
  })
})

describe('barPresets', () => {
  it('offers a flash and a qualify only with a prop count', () => {
    expect(barPresets(5).map((p) => p.id)).toEqual(['flash', 'qualify', 'catches100', 'minute'])
    expect(barPresets(5)[0].bar.target).toBe(5)
    expect(barPresets(5)[1].bar.target).toBe(10)
    expect(barPresets(null).map((p) => p.id)).toEqual(['catches100', 'minute'])
  })
})

describe('barSummary compact', () => {
  it('abbreviates catches, attempts and a limit for a badge', () => {
    expect(
      barSummary(
        { metric: 'catches', stat: 'best', comparator: 'gte', target: 50 },
        { compact: true },
      ),
    ).toBe('50 c.')
    expect(
      barSummary(
        { metric: 'catches', stat: 'count', comparator: 'gte', target: 10 },
        { compact: true },
      ),
    ).toBe('10x')
    expect(
      barSummary(
        { metric: 'duration', stat: 'total', comparator: 'lte', target: 900 },
        { compact: true },
      ),
    ).toBe('\u226415m 00s total')
  })

  it('spells them out in prose, as before', () => {
    expect(barSummary({ metric: 'catches', stat: 'best', comparator: 'gte', target: 50 })).toBe(
      '50 catches',
    )
  })
})

describe('entryProgress compact', () => {
  it('abbreviates catches', () => {
    const entry = {
      bar: { metric: 'catches', stat: 'best', comparator: 'gte', target: 50 } as const,
      achieved: 63,
    }
    expect(entryProgress(entry, { compact: true })).toBe('63 of 50 c.')
    expect(entryProgress(entry)).toBe('63 of 50 catches')
  })
})

describe('entryState', () => {
  const entry = (
    over: Partial<{ done: boolean; skippedAt: string | null; breached: boolean | null }> = {},
  ) => ({
    done: false,
    skippedAt: null,
    breached: false,
    ...over,
  })

  it('tells a breached limit apart from a finished entry', () => {
    expect(entryState(entry({ breached: true }))).toBe('breached')
    expect(entryState(entry({ done: true }))).toBe('done')
    expect(entryState(entry({ skippedAt: '2026-10-13T10:00:00Z', done: true }))).toBe('skipped')
    expect(entryState(entry())).toBe('open')
  })
})
