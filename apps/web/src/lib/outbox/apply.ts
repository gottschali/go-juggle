import type { LogPracticeInput } from '../../api/practice'
import type { PracticeLog, PracticeSession } from '../../api/types'
import type { OutboxEntry } from './types'

/** The session a queued `session.create` stands for until the server has stored it. */
export function localSession(body: {
  id: string
  startedAt: string
  location?: string | null
  note?: string | null
}): PracticeSession {
  return {
    id: body.id,
    startedAt: body.startedAt,
    location: body.location ?? null,
    note: body.note ?? null,
    endedAt: null,
    pausedAt: null,
    pausedSeconds: 0,
    createdAt: body.startedAt,
    updatedAt: body.startedAt,
  }
}

/** The log a queued `log.create` stands for until the server has stored it. */
export function localLog(input: LogPracticeInput): PracticeLog {
  return {
    id: input.id,
    sessionId: input.sessionId ?? null,
    trickId: input.trickId,
    metric: input.metric,
    grain: 'observation',
    attempts: input.attempts,
    sumValue: input.sumValue ?? null,
    maxValue: input.maxValue ?? null,
    minValue: input.minValue ?? null,
    durationSeconds: input.durationSeconds ?? null,
    side: input.side ?? null,
    prop: input.prop ?? null,
    pyramidRunId: input.pyramidRunId ?? null,
    pyramidRow: input.pyramidRow ?? null,
    bestUnconfirmed: false,
    performedAt: input.performedAt,
    createdAt: input.performedAt,
    updatedAt: input.performedAt,
  }
}

export const sessionIdOf = (entry: OutboxEntry): string | undefined =>
  entry.path.match(/^practice-sessions\/([^/]+)/)?.[1]

export const logIdOf = (entry: OutboxEntry): string | undefined =>
  entry.path.match(/^practice-logs\/([^/]+)/)?.[1]

/** The id a queued create carries in its body: the session's or the log's own. */
export const createdId = (entry: OutboxEntry): string | undefined =>
  (entry.body as { id?: string } | undefined)?.id

/** Whole seconds from `from` to `until`, never negative: a pause's length, as the server counts it. */
const secondsBetween = (from: string, until: string): number =>
  Math.max(0, Math.round((Date.parse(until) - Date.parse(from)) / 1000))

/**
 * What the server said about the user's sessions, with the queued writes
 * applied on top, so a refetch can never make a pending write vanish. Each
 * step is idempotent: when the server already has the write (it answered
 * but the entry is not removed yet) applying it again changes nothing.
 */
export function applyToSessions(
  sessions: PracticeSession[],
  entries: OutboxEntry[],
): PracticeSession[] {
  let result = sessions
  for (const entry of entries) {
    const id = sessionIdOf(entry)
    if (entry.op === 'session.create') {
      const body = entry.body as Parameters<typeof localSession>[0]
      if (!result.some((s) => s.id === body.id)) result = [localSession(body), ...result]
      continue
    }
    if (!id) continue
    const body = (entry.body ?? {}) as {
      endedAt?: string
      at?: string
      location?: string
      note?: string
    }
    result = result.map((s) => {
      if (s.id !== id) return s
      switch (entry.op) {
        case 'session.end': {
          // The first end wins, as on the server.
          if (s.endedAt) return s
          // Ending a paused session closes its pause first, as the server does.
          const open = s.pausedAt && body.endedAt ? secondsBetween(s.pausedAt, body.endedAt) : 0
          return {
            ...s,
            endedAt: body.endedAt ?? s.endedAt,
            pausedAt: null,
            pausedSeconds: s.pausedSeconds + open,
          }
        }
        case 'session.pause':
          return s.endedAt || s.pausedAt ? s : { ...s, pausedAt: body.at ?? null }
        case 'session.resume': {
          if (s.endedAt || !s.pausedAt || !body.at) return s
          return {
            ...s,
            pausedAt: null,
            pausedSeconds: s.pausedSeconds + secondsBetween(s.pausedAt, body.at),
          }
        }
        case 'session.update':
          return {
            ...s,
            location: body.location ?? s.location,
            note: body.note ?? s.note,
          }
        default:
          return s
      }
    })
  }
  return result
}

/** A session's logs with the queued log writes applied, oldest first like the server's. */
export function applyToLogs(
  logs: PracticeLog[],
  sessionId: string,
  entries: OutboxEntry[],
): PracticeLog[] {
  let result = logs
  for (const entry of entries) {
    if (entry.op === 'log.create') {
      const input = entry.body as LogPracticeInput
      if (input.sessionId === sessionId && !result.some((l) => l.id === input.id)) {
        result = [...result, localLog(input)]
      }
    } else if (entry.op === 'log.update') {
      const id = logIdOf(entry)
      const edit = entry.body as Partial<PracticeLog>
      result = result.map((l) =>
        l.id === id
          ? {
              ...l,
              attempts: edit.attempts ?? l.attempts,
              sumValue: edit.sumValue ?? null,
              maxValue: edit.maxValue ?? null,
              minValue: edit.minValue ?? null,
              performedAt: edit.performedAt ?? l.performedAt,
              durationSeconds: edit.durationSeconds ?? null,
              prop: edit.prop ?? null,
            }
          : l,
      )
    } else if (entry.op === 'log.delete') {
      const id = logIdOf(entry)
      result = result.filter((l) => l.id !== id)
    }
  }
  return result === logs
    ? logs
    : result.toSorted((a, b) => Date.parse(a.performedAt) - Date.parse(b.performedAt))
}
