import { describe, expect, it } from 'vitest'
import { relativeTime, timeAgo } from './relativeTime'

describe('timeAgo', () => {
  const now = Date.parse('2026-10-05T12:00:00Z')
  it('uses the largest whole unit', () => {
    expect(timeAgo('2026-10-05T11:59:30Z', now)).toBe('just now')
    expect(timeAgo('2026-10-05T09:00:00Z', now)).toBe('3 hours ago')
    expect(timeAgo('2026-10-02T12:00:00Z', now)).toBe('3 days ago')
    expect(timeAgo('2026-08-01T12:00:00Z', now)).toBe('2 months ago')
  })
})

describe('relativeTime', () => {
  const now = Date.parse('2026-10-05T12:00:00Z')
  it('reads both directions, which a due date needs', () => {
    expect(relativeTime('2026-10-02T12:00:00Z', now)).toBe('3 days ago')
    expect(relativeTime('2026-10-08T12:00:00Z', now)).toBe('in 3 days')
    expect(relativeTime('2026-10-05T12:00:20Z', now)).toBe('just now')
  })
})
