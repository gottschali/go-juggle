import { describe, expect, it } from 'vitest'
import { daysUntil, dueLabel, isDue, scheduleSummary } from './reviewSchedule'

describe('dueLabel', () => {
  const now = new Date('2026-10-13T12:00:00Z').getTime()
  const at = (iso: string) => dueLabel(iso, now)

  it('counts whole local days either way', () => {
    expect(daysUntil('2026-10-13T23:00:00Z', now)).toBe(0)
    expect(at('2026-10-13T08:00:00Z')).toBe('due today')
    expect(at('2026-10-14T08:00:00Z')).toBe('due tomorrow')
    expect(at('2026-10-16T08:00:00Z')).toBe('due in 3 days')
    expect(at('2026-10-12T08:00:00Z')).toBe('a day overdue')
    expect(at('2026-10-10T08:00:00Z')).toBe('3 days overdue')
  })
})

describe('isDue', () => {
  const now = new Date('2026-10-13T12:00:00Z').getTime()

  it('is due once the time has passed, unless opted out', () => {
    expect(isDue({ dueAt: '2026-10-13T11:00:00Z', optedOut: false }, now)).toBe(true)
    expect(isDue({ dueAt: '2026-10-14T00:00:00Z', optedOut: false }, now)).toBe(false)
    expect(isDue({ dueAt: '2026-10-13T11:00:00Z', optedOut: true }, now)).toBe(false)
  })
})

describe('scheduleSummary', () => {
  const now = new Date('2026-10-13T12:00:00Z').getTime()

  it('adds the interval onto the due label when there is one', () => {
    expect(scheduleSummary({ dueAt: '2026-10-16T08:00:00Z', intervalDays: 6 }, now)).toBe(
      'due in 3 days, every 6 days',
    )
    expect(scheduleSummary({ dueAt: '2026-10-16T08:00:00Z', intervalDays: 1 }, now)).toBe(
      'due in 3 days, every 1 day',
    )
  })

  it('drops the interval when there is none yet (snoozed, never graded)', () => {
    expect(scheduleSummary({ dueAt: '2026-10-16T08:00:00Z', intervalDays: null }, now)).toBe(
      'due in 3 days',
    )
  })
})
