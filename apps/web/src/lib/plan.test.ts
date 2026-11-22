import { describe, expect, it } from 'vitest'
import type { PlanEntry } from '../api/types'
import {
  emptySlots,
  entryMet,
  entryTrickIds,
  isPlausibleDay,
  planDay,
  planIsOverdue,
  entryPartial,
  planScore,
  planTitle,
} from './plan'

const today = new Date(2026, 9, 14)

type Gate = Pick<PlanEntry, 'done' | 'isLimit' | 'breached' | 'bar' | 'achieved'>
const gate = (fields: Partial<Gate>): Gate => ({
  done: false,
  isLimit: null,
  breached: null,
  bar: null,
  achieved: null,
  ...fields,
})

describe('planTitle', () => {
  it('names the undated queue rather than a day', () => {
    expect(planTitle({ scheduledFor: null }, today)).toBe('Up next')
  })

  it('says today for today', () => {
    expect(planTitle({ scheduledFor: '2026-10-14' }, today)).toBe('Today')
  })

  it('names another day', () => {
    expect(planTitle({ scheduledFor: '2026-10-18' }, today)).toContain('18')
  })
})

describe('planDay', () => {
  it('reads the day in local time, not as a UTC midnight', () => {
    const day = planDay('2026-10-18')
    expect(day.getFullYear()).toBe(2026)
    expect(day.getMonth()).toBe(9)
    expect(day.getDate()).toBe(18)
  })
})

describe('planIsOverdue', () => {
  it('counts a day gone by as overdue, and today as not', () => {
    expect(planIsOverdue({ scheduledFor: '2026-10-13' }, today)).toBe(true)
    expect(planIsOverdue({ scheduledFor: '2026-10-14' }, today)).toBe(false)
  })

  it('leaves the undated queue out: it has no day to miss', () => {
    expect(planIsOverdue({ scheduledFor: null }, today)).toBe(false)
  })
})

describe('isPlausibleDay', () => {
  it('takes a real day', () => {
    expect(isPlausibleDay('2026-10-18')).toBe(true)
  })

  it('refuses the years a date input reports while one is typed', () => {
    expect(isPlausibleDay('0002-10-18')).toBe(false)
    expect(isPlausibleDay('0020-10-18')).toBe(false)
    expect(isPlausibleDay('0202-10-18')).toBe(false)
  })

  it('refuses anything that is not a whole day', () => {
    expect(isPlausibleDay('')).toBe(false)
    expect(isPlausibleDay('2026-10')).toBe(false)
    expect(isPlausibleDay('2026-10-1')).toBe(false)
  })
})

describe('entryMet', () => {
  it('counts a ticked off entry', () => {
    expect(entryMet(gate({ done: true }))).toBe(true)
  })

  it('counts a limit that was respected, and not one that was breached', () => {
    expect(entryMet(gate({ isLimit: true, breached: false }))).toBe(true)
    expect(entryMet(gate({ isLimit: true, breached: true }))).toBe(false)
  })

  it('leaves an open target out', () => {
    expect(entryMet(gate({ isLimit: false, breached: false }))).toBe(false)
    expect(entryMet(gate({}))).toBe(false)
  })
})

describe('planScore', () => {
  it('is the share of entries whose bar was met', () => {
    expect(
      planScore([
        gate({ done: true }),
        gate({}),
        gate({ isLimit: true, breached: false }),
        gate({}),
      ]),
    ).toMatchObject({
      met: 2,
      total: 4,
      share: 0.5,
    })
  })

  it('counts how far open entries have got, as a list does for its goals', () => {
    const bar = (achieved: number, target: number, extra: Partial<PlanEntry> = {}) =>
      gate({
        bar: { comparator: 'gte', metric: 'catches', stat: 'best', target },
        achieved,
        ...extra,
      })
    // One met of four, a quarter of the way on one, three quarters on another.
    const score = planScore([bar(100, 100, { done: true }), bar(25, 100), bar(75, 100), gate({})])
    expect(score.share).toBe(0.25)
    expect(score.relative).toBeCloseTo((1 + 0.25 + 0.75) / 4)
    // Overshooting counts as a whole, never more.
    expect(entryPartial(bar(300, 100))).toBe(1)
    // A limit and an entry without a bar have no way of being part of the way.
    expect(entryPartial(gate({}))).toBe(0)
    expect(
      entryPartial(
        gate({
          bar: { comparator: 'lte', metric: 'duration', stat: 'total', target: 60 },
          achieved: 30,
        }),
      ),
    ).toBe(0)
  })

  it('is zero for an empty plan rather than a division by none', () => {
    expect(planScore([])).toEqual({ met: 0, total: 0, share: 0, relative: 0 })
  })
})

describe('entryTrickIds and emptySlots', () => {
  const entries = [
    { kind: 'trick' as const, trickId: 'a' },
    { kind: 'note' as const, trickId: null },
    { kind: 'review_slot' as const, trickId: null },
    { kind: 'trick' as const, trickId: 'a' },
    { kind: 'review_slot' as const, trickId: null },
  ]

  it('collects the tricks the plan already names, once each', () => {
    expect([...entryTrickIds(entries)]).toEqual(['a'])
  })

  it('counts the slots still waiting for the scheduler', () => {
    expect(emptySlots(entries)).toBe(2)
  })
})
