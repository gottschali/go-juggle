import { describe, expect, it } from 'vitest'
import { practicedSeconds } from './practiceSession'

const start = '2026-10-05T10:00:00Z'
const at = (minutes: number) => new Date(Date.parse(start) + minutes * 60_000).toISOString()

describe('practicedSeconds', () => {
  it('counts a running session up to now', () => {
    expect(practicedSeconds({ startedAt: start, endedAt: null, pausedAt: null, pausedSeconds: 0 }, Date.parse(at(20)))).toBe(20 * 60)
  })
  it('leaves out finished pauses', () => {
    expect(practicedSeconds({ startedAt: start, endedAt: at(60), pausedAt: null, pausedSeconds: 600 })).toBe(50 * 60)
  })
  it('stops counting while paused', () => {
    expect(practicedSeconds({ startedAt: start, endedAt: null, pausedAt: at(30), pausedSeconds: 300 }, Date.parse(at(90)))).toBe(25 * 60)
  })
})
