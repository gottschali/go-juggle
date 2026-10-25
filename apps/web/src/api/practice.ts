import { queryOptions, infiniteQueryOptions } from '@tanstack/react-query'
import type { HandSide } from '../lib/handSide'
import { apiClient } from './client'
import type {
  Comparator,
  Metric,
  MetricStats,
  PatternStats,
  PracticeLog,
  PracticeSession,
  SuggestedTrick,
  TrickConstraints,
} from './types'

export const fetchPracticeSessions = async (): Promise<PracticeSession[]> =>
  apiClient.get('practice-sessions').json<PracticeSession[]>()

export const createPracticeSession = async (
  id: string,
  startedAt: string,
  location?: string,
  note?: string,
): Promise<PracticeSession> =>
  apiClient
    .post('practice-sessions', { json: { id, startedAt, location, note } })
    .json<PracticeSession>()

export const endPracticeSession = async (id: string, endedAt: string): Promise<PracticeSession> =>
  apiClient.patch(`practice-sessions/${id}/end`, { json: { endedAt } }).json<PracticeSession>()

export const pausePracticeSession = async (id: string, at: string): Promise<PracticeSession> =>
  apiClient.patch(`practice-sessions/${id}/pause`, { json: { at } }).json<PracticeSession>()

export const resumePracticeSession = async (id: string, at: string): Promise<PracticeSession> =>
  apiClient.patch(`practice-sessions/${id}/resume`, { json: { at } }).json<PracticeSession>()

/** Corrects a session's start, and for an ended session its end. */
export const updatePracticeSessionTimes = async (
  id: string,
  times: { startedAt: string; endedAt?: string },
): Promise<PracticeSession> =>
  apiClient.patch(`practice-sessions/${id}/times`, { json: times }).json<PracticeSession>()

export const updatePracticeSession = async (
  id: string,
  fields: { location?: string; note?: string },
): Promise<PracticeSession> =>
  apiClient.patch(`practice-sessions/${id}`, { json: fields }).json<PracticeSession>()

/** Sets a session's training constraints (#147), planned or running; undefined clears them. */
export const setSessionConstraints = async (
  id: string,
  constraints: TrickConstraints | undefined,
): Promise<PracticeSession> =>
  apiClient
    .put(`practice-sessions/${id}/constraints`, { json: constraints ? { constraints } : {} })
    .json<PracticeSession>()

export const deletePracticeSession = async (id: string): Promise<void> => {
  await apiClient.delete(`practice-sessions/${id}`)
}

export const fetchSessionLogs = async (sessionId: string): Promise<PracticeLog[]> =>
  apiClient.get(`practice-sessions/${sessionId}/logs`).json<PracticeLog[]>()

/** A page of every one of the user's logs, newest first, performed before before (an ISO time) if given. */
export const fetchLogs = async (before?: string, limit = 100): Promise<PracticeLog[]> =>
  apiClient
    .get('practice-logs', { searchParams: before ? { before, limit } : { limit } })
    .json<PracticeLog[]>()

/** The user's logs that belong to no session, performed in [after, before), oldest first. */
export const fetchSessionlessLogs = async (after: string, before: string): Promise<PracticeLog[]> =>
  apiClient
    .get('practice-logs', { searchParams: { sessionless: true, after, before, limit: 100 } })
    .json<PracticeLog[]>()

/** Takes logs made without a session into one; resolves to those it took. */
export const attachLogsToSession = async (
  sessionId: string,
  logIds: string[],
): Promise<PracticeLog[]> =>
  apiClient.post(`practice-sessions/${sessionId}/logs`, { json: { logIds } }).json<PracticeLog[]>()

export const fetchTrickLogs = async (trickId: string, limit = 20): Promise<PracticeLog[]> =>
  apiClient.get('practice-logs', { searchParams: { trickId, limit } }).json<PracticeLog[]>()

export interface LogPracticeInput {
  id: string
  sessionId?: string
  trickId: string
  metric: Metric
  attempts: number
  sumValue?: number
  maxValue?: number
  minValue?: number
  performedAt: string
  /** The hand a one-sided pattern was done on. */
  side?: HandSide
  /**
   * On a catches log: the time the same run took, for a run measured
   * both ways. One log, so it deletes and counts as one run; the ratio is
   * what the user's own catches-per-minute is measured from (#203).
   */
  durationSeconds?: number
}

// grain is always 'observation' from this app: a single quick-logged
// attempt. Pre-aggregated 'summary' rows (e.g. importing an external
// tracker's totals) aren't exposed as a UI flow yet.
export const logPractice = async (input: LogPracticeInput): Promise<PracticeLog> =>
  apiClient.post('practice-logs', { json: { ...input, grain: 'observation' } }).json<PracticeLog>()

/** The fields a log can be corrected in: what was read, and when. */
export interface EditLogInput {
  attempts: number
  sumValue?: number
  maxValue?: number
  minValue?: number
  performedAt: string
  /** A catches log's run time; left out, the log measures catches only. */
  durationSeconds?: number
}

/** Corrects an existing log, e.g. a typo or a date entered from a notebook. */
export const updatePracticeLog = async (id: string, input: EditLogInput): Promise<PracticeLog> =>
  apiClient.patch(`practice-logs/${id}`, { json: input }).json<PracticeLog>()

export const deletePracticeLog = async (id: string): Promise<void> => {
  await apiClient.delete(`practice-logs/${id}`)
}

export const fetchTrickStats = async (trickId: string): Promise<MetricStats[]> =>
  apiClient.get(`tricks/${trickId}/stats`).json<MetricStats[]>()

/**
 * The user's other tricks for the same pattern (1663 and 6631 are one
 * throw sequence), and the record over all of them together. Empty for a
 * trick without a siteswap or without rotations of its own.
 */
export const fetchTrickPattern = async (trickId: string): Promise<PatternStats> =>
  apiClient.get(`tricks/${trickId}/pattern`).json<PatternStats>()

/** The user's tricks, least recently practiced first; excludeSnoozed leaves out those they snoozed in their suggestions. */
export const fetchLeastRecentlyPracticed = async (
  limit = 5,
  excludeSnoozed = false,
  sessionId?: string,
): Promise<SuggestedTrick[]> =>
  apiClient
    .get('tricks/least-recent', {
      searchParams: { limit, excludeSnoozed, ...(sessionId ? { sessionId } : {}) },
    })
    .json<SuggestedTrick[]>()

/** Hides a trick from the practice suggestions for the user's snooze length; resolves to when it comes back. */
export const snoozeTrick = async (trickId: string): Promise<string> =>
  (await apiClient.put(`tricks/${trickId}/snooze`).json<{ until: string }>()).until

export const unsnoozeTrick = async (trickId: string): Promise<void> => {
  await apiClient.delete(`tricks/${trickId}/snooze`)
}

export type { Comparator, Metric }

// The practice sessions and the raw log feed. The reads that are about one
// trick (its logs, stats and pattern, and the least recently practised
// tricks) are keyed under `['tricks', ...]` instead, in ./tricks, so that
// one trick invalidation covers them.
const key = ['practice'] as const

export const practiceQueries = {
  /** Every session and log read. */
  all: () => key,
  /** The user's sessions. Its key is also the prefix of one session's logs. */
  sessions: () => queryOptions({ queryKey: [...key, 'sessions'], queryFn: fetchPracticeSessions }),
  sessionLogs: (sessionId: string) =>
    queryOptions({
      queryKey: [...key, 'sessions', sessionId, 'logs'],
      queryFn: () => fetchSessionLogs(sessionId),
    }),
  /** Every read of the whole-account log feed, page size and window alike. */
  allLogs: () => [...key, 'logs'],
  /** The newest logs first, a page at a time. */
  logFeed: (pageSize: number) =>
    infiniteQueryOptions({
      queryKey: [...key, 'logs', 'feed', pageSize],
      queryFn: ({ pageParam }: { pageParam: string | undefined }) => fetchLogs(pageParam, pageSize),
      initialPageParam: undefined as string | undefined,
      getNextPageParam: (last: PracticeLog[]) =>
        last.length < pageSize ? undefined : last[last.length - 1].performedAt,
    }),
  /** The logs in a time window that belong to no session. */
  sessionlessLogs: (after: string, before: string) =>
    queryOptions({
      queryKey: [...key, 'logs', 'sessionless', after, before],
      queryFn: () => fetchSessionlessLogs(after, before),
    }),
  /** One window of the log feed: the logs just before an instant. */
  logsBefore: (before: string, limit: number) =>
    queryOptions({
      queryKey: [...key, 'logs', 'before', before, limit],
      queryFn: () => fetchLogs(before, limit),
    }),
}
