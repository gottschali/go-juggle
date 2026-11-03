import { describe, expect, it } from 'vitest'
import { reminderDue } from './guestReminder'

const day = 24 * 3_600_000
const now = Date.parse('2026-11-10T12:00:00Z')
const created = (daysAgo: number) => new Date(now - daysAgo * day).toISOString()

describe('reminderDue', () => {
  it('waits for the 10th log or a week', () => {
    expect(reminderDue(created(1), 9, null, now)).toBe(false)
    expect(reminderDue(created(1), 10, null, now)).toBe(true)
    expect(reminderDue(created(8), 0, null, now)).toBe(true)
  })

  it('stays quiet for a week after it was seen', () => {
    expect(reminderDue(created(30), 50, now - 2 * day, now)).toBe(false)
    expect(reminderDue(created(30), 50, now - 8 * day, now)).toBe(true)
  })
})
