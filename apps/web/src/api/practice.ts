import { queryOptions } from '@tanstack/react-query'
import type { HandSide } from '../lib/handSide'
import type { PropKind } from '../lib/props'
import type { NewOutboxEntry } from '../lib/outbox/types'
import { createdId, localLog, localSession } from '../lib/outbox/apply'
import { practiceOutbox } from '../lib/outbox/instance'
import { apiClient } from './client'
import { captureSessionLocation } from './profile'
import type {
  Comparator,
  Metric,
  MetricStats,
  PatternStats,
  PracticeLog,
  PracticeSession,
  PyramidRun,
  RecordingResult,
  SuggestedTrick,
  TrickConstraints,
  UnsortedRuns,
} from './types'
import { signedInRead } from '../lib/session'

/**
 * The group an edit or delete of a log belongs to: its session's, when the
 * log's create is still in the outbox, so a parked create holds it back.
 */
const logGroup = async (logId: string): Promise<string> => {
  const create = (await practiceOutbox.list()).find(
    (e) => e.op === 'log.create' && createdId(e) === logId,
  )
  return create?.group ?? logId
}

/**
 * Stores a write for the signed-in user and tries to send it. Signed out, a
 * guest is started first: an entry belongs to a user, and one stored
 * for nobody would never be sent. That needs the server, so offline and
 * signed out a write fails.
 */
const queueWrite = async (entry: Omit<NewOutboxEntry, 'userId'>) =>
  practiceOutbox.submit({
    ...entry,
    userId: practiceOutbox.currentUser() ?? (await practiceOutbox.ensureUser()),
  })

export const fetchPracticeSessions = async (): Promise<PracticeSession[]> =>
  apiClient.get('practice-sessions').json<PracticeSession[]>()

/**
 * The writes below go through the outbox (ADR 0004): stored on the device
 * first, then sent in order, so they survive a dropped connection. They
 * resolve once the write is stored; when the server has answered by then
 * (online) a refusal is thrown as it would be for a plain request.
 */
export const createPracticeSession = async (
  id: string,
  startedAt: string,
  location?: string,
  note?: string,
): Promise<PracticeSession> => {
  const result = await queueWrite({
    group: id,
    op: 'session.create',
    path: 'practice-sessions',
    method: 'POST',
    body: { id, startedAt, location, note },
  })
  if (result.sent) {
    void captureSessionLocation(id)
    return result.body as PracticeSession
  }
  return localSession({ id, startedAt, location, note })
}

/** Records a completed session directly, including any pin, without starting live practice. */
export const createPastPracticeSession = async (
  fields: NonNullable<
    import('./schema').operations['create-practice-session']['requestBody']
  >['content']['application/json'],
): Promise<PracticeSession> =>
  apiClient.post('practice-sessions', { json: fields }).json<PracticeSession>()

const sessionWrite = async (
  op: 'session.end' | 'session.pause' | 'session.resume',
  id: string,
  action: string,
  body: object,
): Promise<void> => {
  await queueWrite({
    group: id,
    op,
    path: `practice-sessions/${id}/${action}`,
    method: 'PATCH',
    body,
  })
}

export const endPracticeSession = (id: string, endedAt: string): Promise<void> =>
  sessionWrite('session.end', id, 'end', { endedAt })

export const pausePracticeSession = (id: string, at: string): Promise<void> =>
  sessionWrite('session.pause', id, 'pause', { at })

export const resumePracticeSession = (id: string, at: string): Promise<void> =>
  sessionWrite('session.resume', id, 'resume', { at })

/** Corrects a session's start, and for an ended session its end. */
export const updatePracticeSessionTimes = async (
  id: string,
  times: { startedAt: string; endedAt?: string; linkUrl?: string; mapTag?: string },
): Promise<PracticeSession> =>
  apiClient.patch(`practice-sessions/${id}/times`, { json: times }).json<PracticeSession>()

/** Sets a running session's location and note. */
export const updatePracticeSession = async (
  id: string,
  fields: { location?: string; note?: string },
): Promise<void> => {
  await queueWrite({
    group: id,
    op: 'session.update',
    path: `practice-sessions/${id}`,
    method: 'PATCH',
    body: fields,
  })
}

/** Sets a plan's location and note. Plans are online-only. */
export const updatePlanDetails = async (
  id: string,
  fields: { location?: string; note?: string },
): Promise<PracticeSession> =>
  apiClient.patch(`practice-sessions/${id}`, { json: fields }).json<PracticeSession>()

/** Sets a session's training constraints, planned or running; undefined clears them. */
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

/** Takes in a session a watch or another app recorded: a file of the Open Juggling Log. */
export const importRecording = async (recording: unknown): Promise<RecordingResult> =>
  apiClient.post('import/open-juggling-log', { json: recording }).json<RecordingResult>()

/** The recorded runs whose trick is unknown, in groups, the newest session's first. */
export const fetchUnsortedRuns = async (): Promise<UnsortedRuns[]> =>
  apiClient.get('unsorted-runs').json<UnsortedRuns[]>()

/** Logs unsorted runs of a session, by their numbers, for a trick. */
export const sortRuns = async (
  sessionId: string,
  runs: number[],
  trickId: string,
): Promise<PracticeLog[]> =>
  apiClient
    .post(`practice-sessions/${sessionId}/unsorted-runs/sort`, { json: { runs, trickId } })
    .json<PracticeLog[]>()

export const discardRuns = async (sessionId: string, runs: number[]): Promise<void> => {
  await apiClient.post(`practice-sessions/${sessionId}/unsorted-runs/discard`, { json: { runs } })
}

/** Lets a run a watch counted be a best, with the lower ones of the trick; returns the changed logs. */
export const confirmBest = async (logId: string): Promise<PracticeLog[]> =>
  apiClient.post(`practice-logs/${logId}/confirm-best`).json<PracticeLog[]>()

export const fetchSessionLogs = async (sessionId: string): Promise<PracticeLog[]> =>
  apiClient.get(`practice-sessions/${sessionId}/logs`).json<PracticeLog[]>()

/** Some of the user's logs, newest first: past the first offset, or performed before an ISO time. */
export const fetchLogs = async (searchParams: {
  limit: number
  offset?: number
  before?: string
}): Promise<PracticeLog[]> => apiClient.get('practice-logs', { searchParams }).json<PracticeLog[]>()

/** The user's logs that belong to no session, performed in [after, before), oldest first. */
export const fetchSessionlessLogs = async (after: string, before: string): Promise<PracticeLog[]> =>
  apiClient
    .get('practice-logs/sessionless', { searchParams: { after, before, limit: 100 } })
    .json<PracticeLog[]>()

/** Takes logs made without a session into one; resolves to those it took. */
export const attachLogsToSession = async (
  sessionId: string,
  logIds: string[],
): Promise<PracticeLog[]> =>
  apiClient.post(`practice-sessions/${sessionId}/logs`, { json: { logIds } }).json<PracticeLog[]>()

export const fetchTrickLogs = async (trickId: string, limit = 20): Promise<PracticeLog[]> =>
  apiClient.get(`tricks/${trickId}/logs`, { searchParams: { limit } }).json<PracticeLog[]>()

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
  /** What the log was juggled with; left out, it counts as the trick's prop. */
  prop?: PropKind
  /**
   * On a catches log: the time the same run took, for a run measured
   * both ways. One log, so it deletes and counts as one run; the ratio is
   * what the user's own catches-per-minute is measured from.
   */
  durationSeconds?: number
  /** The pyramid run and row (0 the base) a made rep or a top run was logged in. */
  pyramidRunId?: string
  pyramidRow?: number
}

// grain is always 'observation' from this app: a single quick-logged
// attempt. Pre-aggregated 'summary' rows (e.g. importing an external
// tracker's totals) aren't exposed as a UI flow yet.
export const logPractice = async (input: LogPracticeInput): Promise<PracticeLog> => {
  const body = { ...input, grain: 'observation' }
  const result = await queueWrite({
    group: input.sessionId ?? input.id,
    op: 'log.create',
    path: 'practice-logs',
    method: 'POST',
    body,
  })
  if (result.sent) {
    void import('../lib/achievementToast')
      .then(({ celebrateLog }) => celebrateLog(input.id))
      .catch(() => {})
    return result.body as PracticeLog
  }
  return localLog(input)
}

/**
 * Saves a pyramid run whole, as it stands after an attempt. Through
 * the outbox like the logs, in the session's group, so the run is stored
 * before the logs that point at it, online or not.
 */
export const savePyramidRun = async (
  run: Pick<PyramidRun, 'id' | 'sessionId' | 'planItemId' | 'rows' | 'strict' | 'result'> & {
    completedAt?: string
  },
): Promise<void> => {
  const { id, ...body } = run
  await queueWrite({
    group: run.sessionId,
    op: 'pyramid.save',
    path: `pyramid-runs/${id}`,
    method: 'PUT',
    body,
  })
}

/** The fields a log can be corrected in: what was read, and when. */
export interface EditLogInput {
  attempts: number
  sumValue?: number
  maxValue?: number
  minValue?: number
  performedAt: string
  /** A catches log's run time; left out, the log measures catches only. */
  durationSeconds?: number
  /** What it was juggled with; left out, it counts as the trick's prop. */
  prop?: PropKind
}

/** Corrects an existing log, e.g. a typo or a date entered from a notebook. */
export const updatePracticeLog = async (id: string, input: EditLogInput): Promise<void> => {
  await queueWrite({
    group: await logGroup(id),
    op: 'log.update',
    path: `practice-logs/${id}`,
    method: 'PATCH',
    body: input,
  })
}

export const deletePracticeLog = async (id: string): Promise<void> => {
  await queueWrite({
    group: await logGroup(id),
    op: 'log.delete',
    path: `practice-logs/${id}`,
    method: 'DELETE',
  })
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
  sessions: () =>
    queryOptions({
      queryKey: [...key, 'sessions'],
      queryFn: signedInRead([], fetchPracticeSessions),
    }),
  sessionLogs: (sessionId: string) =>
    queryOptions({
      queryKey: [...key, 'sessions', sessionId, 'logs'],
      queryFn: () => fetchSessionLogs(sessionId),
    }),
  /** Whether a query key is one session's logs: `[practice, sessions, <id>, logs]`. */
  isSessionLogsKey: (queryKey: readonly unknown[]) =>
    queryKey.length === 4 && queryKey[1] === 'sessions' && queryKey[3] === 'logs',
  /** The recorded runs whose trick is unknown, of every session. */
  unsortedRuns: () =>
    queryOptions({
      queryKey: [...key, 'unsorted-runs'],
      queryFn: signedInRead([], fetchUnsortedRuns),
    }),
  /** Every read of the whole-account log feed, page size and window alike. */
  allLogs: () => [...key, 'logs'],
  /** One page of every log, newest first, by its number from 1. */
  logPage: (page: number, pageSize: number) =>
    queryOptions({
      queryKey: [...key, 'logs', 'page', page, pageSize],
      queryFn: () =>
        fetchLogs({ limit: pageSize, offset: Math.min((page - 1) * pageSize, 2_147_483_647) }),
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
      queryFn: () => fetchLogs({ before, limit }),
    }),
}
