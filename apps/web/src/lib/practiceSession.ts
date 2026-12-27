import type { PracticeLog, PracticeSession } from '../api/types'
import i18next from 'i18next'
import { lazyDateFormat } from './dateFormat'

type SessionTimes = Pick<PracticeSession, 'startedAt' | 'endedAt' | 'pausedAt' | 'pausedSeconds'>

const ms = (iso: string) => new Date(iso).getTime()

const sessionDateTime = lazyDateFormat({
  weekday: 'short',
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

/** A readable session timestamp in the viewer's local time. */
export const formatSessionDateTime = (iso: string) => sessionDateTime.format(new Date(iso))

/**
 * Seconds actually practiced in a session: from its start to its end (or
 * now, or the start of the pause it's in), less the time spent paused.
 */
export function practicedSeconds(session: SessionTimes, now = Date.now()): number {
  const until = session.endedAt
    ? ms(session.endedAt)
    : session.pausedAt
      ? ms(session.pausedAt)
      : now
  return Math.max(0, (until - ms(session.startedAt)) / 1000 - session.pausedSeconds)
}

export const isPaused = (session: SessionTimes) => !session.endedAt && Boolean(session.pausedAt)

/** A time of day, as hours and minutes. */
export const clockTime = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

/**
 * A running session in a line: running since its start, or paused since
 * the pause began. The header's indicator and the session's notification
 * say it.
 */
export const sessionStatusLabel = (session: SessionTimes): string =>
  session.pausedAt && isPaused(session)
    ? i18next.t('practice.activeSessionIndicator.sessionPaused', {
        clockTime: clockTime(session.pausedAt),
      })
    : i18next.t('practice.activeSessionIndicator.sessionRunning', {
        clockTime: clockTime(session.startedAt),
      })

/** The longest a session may last, as the server enforces it. */
export const MAX_SESSION_MS = 24 * 60 * 60 * 1000

/**
 * What's wrong with a session's start and end (null for a running one),
 * in the server's own terms, or null if nothing is: neither in the
 * future, the end after the start, and at most a day between them.
 */
export function sessionTimesProblem(
  startedAt: Date,
  endedAt: Date | null,
  now = new Date(),
): string | null {
  if (Number.isNaN(startedAt.getTime()) || (endedAt && Number.isNaN(endedAt.getTime())))
    return i18next.t('practice.session.enterDateTime')
  if (startedAt > now) return i18next.t('practice.session.cantStart')
  if (!endedAt) return null
  if (endedAt > now) return i18next.t('practice.session.cantEnd')
  if (endedAt <= startedAt) return i18next.t('practice.session.endAfter')
  if (endedAt.getTime() - startedAt.getTime() > MAX_SESSION_MS)
    return i18next.t('practice.session.lastDay')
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

/** A running session nobody has touched for this long is considered forgotten. */
export const INACTIVITY_LIMIT_MS = 60 * 60 * 1000

/** How long after the last log a forgotten session is guessed to have ended. */
export const END_AFTER_LAST_LOG_MS = 30 * 60 * 1000

type SessionActivity = SessionTimes & Pick<PracticeSession, 'updatedAt'>

/** When a session's last log was made, or null without logs. */
export function lastLogAt(logs: Pick<PracticeLog, 'performedAt'>[]): number | null {
  return logs.length === 0 ? null : Math.max(...logs.map((l) => ms(l.performedAt)))
}

/** The last sign of life of a session: its start, last change (a pause, a resume, ...), or last log. */
export function lastActivity(
  session: SessionActivity,
  logs: Pick<PracticeLog, 'performedAt'>[],
): number {
  return Math.max(ms(session.startedAt), ms(session.updatedAt), lastLogAt(logs) ?? 0)
}

/**
 * The best guess for when a forgotten session ended: when it was paused,
 * else half an hour after its last log (or its start), kept within what
 * the server accepts (after the start, at most a day, not in the future).
 */
export function suggestedEnd(
  session: SessionTimes,
  logs: Pick<PracticeLog, 'performedAt'>[],
  now = Date.now(),
): Date {
  const start = ms(session.startedAt)
  const guess = session.pausedAt
    ? ms(session.pausedAt)
    : (lastLogAt(logs) ?? start) + END_AFTER_LAST_LOG_MS
  const latest = Math.min(now, start + MAX_SESSION_MS)
  // Whole minutes, like the datetime-local inputs it's edited in.
  const minute = 60_000
  return new Date(Math.floor(Math.max(start + minute, Math.min(guess, latest)) / minute) * minute)
}

/** Whether a session started more than a day ago: logging into it is worth a warning. */
export const startedOverADayAgo = (session: Pick<PracticeSession, 'startedAt'>, now = Date.now()) =>
  now - ms(session.startedAt) > 24 * 60 * 60 * 1000
