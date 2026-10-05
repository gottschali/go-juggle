import type { PracticeSession } from '../api/types'

type SessionTimes = Pick<PracticeSession, 'startedAt' | 'endedAt' | 'pausedAt' | 'pausedSeconds'>

const ms = (iso: string) => new Date(iso).getTime()

/**
 * Seconds actually practiced in a session: from its start to its end (or
 * now, or the start of the pause it's in), less the time spent paused.
 */
export function practicedSeconds(session: SessionTimes, now = Date.now()): number {
  const until = session.endedAt ? ms(session.endedAt) : session.pausedAt ? ms(session.pausedAt) : now
  return Math.max(0, (until - ms(session.startedAt)) / 1000 - session.pausedSeconds)
}

export const isPaused = (session: SessionTimes) => !session.endedAt && Boolean(session.pausedAt)

/** The longest a session may last, as the server enforces it. */
export const MAX_SESSION_MS = 24 * 60 * 60 * 1000

/**
 * What's wrong with a session's start and end (null for a running one),
 * in the server's own terms, or null if nothing is: neither in the
 * future, the end after the start, and at most a day between them.
 */
export function sessionTimesProblem(startedAt: Date, endedAt: Date | null, now = new Date()): string | null {
  if (Number.isNaN(startedAt.getTime()) || (endedAt && Number.isNaN(endedAt.getTime()))) return 'Enter a date and time.'
  if (startedAt > now) return "A session can't start in the future."
  if (!endedAt) return null
  if (endedAt > now) return "A session can't end in the future."
  if (endedAt <= startedAt) return 'A session has to end after it starts.'
  if (endedAt.getTime() - startedAt.getTime() > MAX_SESSION_MS) return 'A session can last at most a day.'
  return null
}

/** An ISO time as a datetime-local input's value (local time, to the minute). */
export function toLocalInput(iso: string): string {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** A datetime-local input's value (local time) as a Date. */
export const fromLocalInput = (value: string): Date => new Date(value)
