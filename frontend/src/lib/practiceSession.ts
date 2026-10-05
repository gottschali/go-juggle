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
