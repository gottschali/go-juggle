import { describe, expect, it } from 'vitest'
import {
  fromLocalInput,
  lastActivity,
  practicedSeconds,
  sessionTimesProblem,
  suggestedEnd,
  toLocalInput,
} from './practiceSession'

const start = '2026-10-05T10:00:00Z'
const at = (minutes: number) => new Date(Date.parse(start) + minutes * 60_000).toISOString()

describe('practicedSeconds', () => {
  it('counts a running session up to now', () => {
    expect(
      practicedSeconds(
        { startedAt: start, endedAt: null, pausedAt: null, pausedSeconds: 0 },
        Date.parse(at(20)),
      ),
    ).toBe(20 * 60)
  })
  it('leaves out finished pauses', () => {
    expect(
      practicedSeconds({ startedAt: start, endedAt: at(60), pausedAt: null, pausedSeconds: 600 }),
    ).toBe(50 * 60)
  })
  it('stops counting while paused', () => {
    expect(
      practicedSeconds(
        { startedAt: start, endedAt: null, pausedAt: at(30), pausedSeconds: 300 },
        Date.parse(at(90)),
      ),
    ).toBe(25 * 60)
  })
})

describe('sessionTimesProblem', () => {
  const now = new Date('2026-10-05T12:00:00Z')
  const t = (iso: string) => new Date(iso)
  it('accepts a running session and an ended one within a day', () => {
    expect(sessionTimesProblem(t('2026-10-05T10:00:00Z'), null, now)).toBeNull()
    expect(
      sessionTimesProblem(t('2026-10-04T12:00:00Z'), t('2026-10-05T12:00:00Z'), now),
    ).toBeNull()
  })
  it('names what is wrong', () => {
    expect(sessionTimesProblem(t('2026-10-05T13:00:00Z'), null, now)).toMatch(/start in the future/)
    expect(sessionTimesProblem(t('2026-10-05T10:00:00Z'), t('2026-10-05T13:00:00Z'), now)).toMatch(
      /end in the future/,
    )
    expect(sessionTimesProblem(t('2026-10-05T10:00:00Z'), t('2026-10-05T09:00:00Z'), now)).toMatch(
      /end after it starts/,
    )
    expect(sessionTimesProblem(t('2026-10-03T10:00:00Z'), t('2026-10-05T11:00:00Z'), now)).toMatch(
      /at most a day/,
    )
    expect(sessionTimesProblem(t('nope'), null, now)).toMatch(/date and time/)
  })
})

describe('toLocalInput', () => {
  it('round-trips through a DateTimePicker value to the minute', () => {
    const iso = '2026-10-05T10:42:00.000Z'
    expect(toLocalInput(iso)).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:00$/)
    expect(fromLocalInput(toLocalInput(iso)).toISOString()).toBe(iso)
  })

  it('reads an empty or unreadable value as an invalid date', () => {
    expect(Number.isNaN(fromLocalInput(null).getTime())).toBe(true)
    expect(Number.isNaN(fromLocalInput('').getTime())).toBe(true)
    expect(Number.isNaN(fromLocalInput('5 Oct').getTime())).toBe(true)
  })
})

describe('forgotten sessions', () => {
  const running = {
    startedAt: start,
    endedAt: null,
    pausedAt: null,
    pausedSeconds: 0,
    updatedAt: start,
  }
  const logs = [{ performedAt: at(10) }, { performedAt: at(40) }]

  it('takes the latest of start, change, and log as the last activity', () => {
    expect(lastActivity(running, [])).toBe(Date.parse(start))
    expect(lastActivity(running, logs)).toBe(Date.parse(at(40)))
    expect(lastActivity({ ...running, updatedAt: at(50) }, logs)).toBe(Date.parse(at(50)))
  })

  it('guesses half an hour after the last log, or the start', () => {
    const now = Date.parse(at(600))
    expect(suggestedEnd(running, logs, now).toISOString()).toBe(at(70))
    expect(suggestedEnd(running, [], now).toISOString()).toBe(at(30))
  })

  it('takes a paused session to have ended when it was paused', () => {
    expect(
      suggestedEnd({ ...running, pausedAt: at(45) }, logs, Date.parse(at(600))).toISOString(),
    ).toBe(at(45))
  })

  it('never suggests the future, nor more than a day', () => {
    expect(suggestedEnd(running, logs, Date.parse(at(55))).toISOString()).toBe(at(55))
    expect(
      suggestedEnd(running, [{ performedAt: at(24 * 60 + 5) }], Date.parse(at(3000))).toISOString(),
    ).toBe(at(24 * 60))
  })
})
