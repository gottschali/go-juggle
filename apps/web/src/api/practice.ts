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
): Promise<SuggestedTrick[]> =>
  apiClient
    .get('tricks/least-recent', { searchParams: { limit, excludeSnoozed } })
    .json<SuggestedTrick[]>()

/** Hides a trick from the practice suggestions for the user's snooze length; resolves to when it comes back. */
export const snoozeTrick = async (trickId: string): Promise<string> =>
  (await apiClient.put(`tricks/${trickId}/snooze`).json<{ until: string }>()).until

export const unsnoozeTrick = async (trickId: string): Promise<void> => {
  await apiClient.delete(`tricks/${trickId}/snooze`)
}

export type { Comparator, Metric }
