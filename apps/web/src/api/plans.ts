import { queryOptions } from '@tanstack/react-query'
import { apiClient } from './client'
import { captureSessionLocation } from './profile'
import { uuidv7 } from '../lib/uuid'
import type {
  Bar,
  Plan,
  PlanEntry,
  PlanEntryKind,
  PlanWatch,
  PracticeSession,
  PyramidRun,
  PyramidSettings,
} from './types'
import { signedInRead } from '../lib/session'

/**
 * Practice plans: sessions that have not started. The
 * entries live under the session rather than the plan, because a session
 * stops being a plan the moment it starts while its entries carry on
 * mattering.
 */

/** The user's plans: overdue and today first, then the rest of the diary, then the undated "Up next". */
export const fetchPlans = async (): Promise<Plan[]> =>
  apiClient.get('practice-plans').json<Plan[]>()

/** The "Up next" queue, made on first use, so its id comes from the server. */
export const fetchUpNext = async (): Promise<Plan> =>
  apiClient.get('practice-plans/up-next').json<Plan>()

export interface PlanFields {
  /** A local day, YYYY-MM-DD; omit for the "Up next" queue. */
  scheduledFor?: string
  location?: string
  note?: string
}

export const createPlan = async (id: string, fields: PlanFields = {}): Promise<Plan> =>
  apiClient.post('practice-plans', { json: { id, ...fields } }).json<Plan>()

/** Moves a plan to another day, or back to the "Up next" queue with null. */
export const reschedulePlan = async (id: string, scheduledFor: string | null): Promise<Plan> =>
  apiClient.patch(`practice-plans/${id}`, { json: { scheduledFor } }).json<Plan>()

/** Runs a plan: it becomes the active session, keeping its id and its entries. */
export const startPlan = async (id: string, startedAt: string): Promise<PracticeSession> => {
  const session = await apiClient
    .post(`practice-plans/${id}/start`, { json: { startedAt } })
    .json<PracticeSession>()
  void captureSessionLocation(session.id)
  return session
}

/** Whether a plan was sent to the watch, fetched by it, and changed since. */
export const fetchPlanWatch = async (id: string): Promise<PlanWatch> =>
  apiClient.get(`practice-plans/${id}/watch`).json<PlanWatch>()

/** Puts a plan among those the watch fetches, or takes it back. */
export const sendPlanToWatch = async (id: string, send: boolean): Promise<PlanWatch> =>
  apiClient.put(`practice-plans/${id}/watch`, { json: { send } }).json<PlanWatch>()

export const deletePlan = async (id: string): Promise<void> => {
  await apiClient.delete(`practice-plans/${id}`)
}

/** A session's plan, planned or running, with each entry's progress read from the logs. */
export const fetchPlanEntries = async (sessionId: string): Promise<PlanEntry[]> =>
  apiClient.get(`practice-sessions/${sessionId}/plan`).json<PlanEntry[]>()

export interface PlanEntryInput {
  id: string
  kind: PlanEntryKind
  trickId?: string
  note?: string
  /** This entry's own bar; omit to use the trick's criterion. */
  bar?: Bar
  /** Ring when the gate is crossed. Only a total-duration bar can. */
  alarm?: boolean
  /** Practise the trick as a pyramid, with these settings. */
  pyramid?: PyramidSettings
}

export const addPlanEntry = async (sessionId: string, input: PlanEntryInput): Promise<PlanEntry> =>
  apiClient.post(`practice-sessions/${sessionId}/plan`, { json: input }).json<PlanEntry>()

/**
 * Edits what an entry asks for. Both fields replace what is stored: a
 * null bar clears the override, so the trick's criterion applies again,
 * and the note has to be passed back to keep it.
 */
export const updatePlanEntry = async (
  id: string,
  fields: { note: string | null; bar: Bar | null; alarm?: boolean },
): Promise<PlanEntry> =>
  apiClient.patch(`practice-plan-entries/${id}`, { json: fields }).json<PlanEntry>()

/** Moves an entry between two neighbours, named by their ids; null means the top or the bottom of the plan. */
export const movePlanEntry = async (
  id: string,
  neighbours: { afterId: string | null; beforeId: string | null },
): Promise<PlanEntry> =>
  // retry: 0 because moving is not idempotent: a repeat would key the
  // entry against neighbours that have meanwhile moved.
  apiClient
    .post(`practice-plan-entries/${id}/move`, { json: neighbours, retry: 0 })
    .json<PlanEntry>()

/**
 * Lays the plan out as a warmup: a prerequisite before the trick that
 * needs it, otherwise the fewest props first. Notes keep their places.
 */
export const sortPlanEntries = async (sessionId: string): Promise<PlanEntry[]> =>
  apiClient.post(`practice-sessions/${sessionId}/plan/sort`).json<PlanEntry[]>()

/**
 * Ticks an entry off by hand; null un-ticks it. The request still carries
 * the retired `skippedAt`, always null: the app no longer sets entries aside
 * (an entry moves to Up next instead), and the server ignores the column.
 */
export const setPlanEntryState = async (
  id: string,
  state: { completedAt: string | null },
): Promise<PlanEntry> =>
  apiClient
    .post(`practice-plan-entries/${id}/state`, { json: { ...state, skippedAt: null } })
    .json<PlanEntry>()

/** Sets a trick entry up as a pyramid, or with null takes the pyramid away. */
export const setPlanEntryPyramid = async (
  id: string,
  pyramid: PyramidSettings | null,
): Promise<PlanEntry> =>
  pyramid
    ? apiClient.put(`practice-plan-entries/${id}/pyramid`, { json: pyramid }).json<PlanEntry>()
    : apiClient.delete(`practice-plan-entries/${id}/pyramid`).json<PlanEntry>()

/** The pyramid runs practised in a session, oldest first. */
export const fetchPyramidRuns = async (sessionId: string): Promise<PyramidRun[]> =>
  apiClient.get(`practice-sessions/${sessionId}/pyramid-runs`).json<PyramidRun[]>()

export const deletePlanEntry = async (id: string): Promise<void> => {
  await apiClient.delete(`practice-plan-entries/${id}`)
}

/**
 * Puts an entry on the "Up next" queue (`queue`, from `fetchUpNext`), for a
 * trick from its page, a list's suggestion or an entry moved off a plan. One
 * way with a trick the queue already names: it is not added twice but moved
 * to the front, to be the next one practised. Anything else goes on the end.
 */
export async function putOnUpNext(
  queue: Plan,
  entry: Omit<PlanEntryInput, 'id'>,
): Promise<PlanEntry> {
  const queued = await fetchPlanEntries(queue.id)
  const already = entry.trickId
    ? queued.find((e) => e.kind === 'trick' && e.trickId === entry.trickId)
    : undefined
  if (already) {
    const first = queued[0]
    if (first && already.id !== first.id) {
      return movePlanEntry(already.id, { afterId: null, beforeId: first.id })
    }
    return already
  }
  return addPlanEntry(queue.id, { id: uuidv7(), ...entry })
}

// A plan and the entries on it, under one subtree: `['practice-plans']`
// covers both, which is what a new or reordered entry needs.
const key = ['practice-plans'] as const

export const planQueries = {
  /** Every plan read, entries included. */
  all: () => key,
  list: () => queryOptions({ queryKey: [...key, 'all'], queryFn: signedInRead([], fetchPlans) }),
  upNext: () => queryOptions({ queryKey: [...key, 'up-next'], queryFn: fetchUpNext }),
  /** A session's plan entries. Plans are read through the session they run as. */
  entries: (sessionId: string) =>
    queryOptions({
      queryKey: [...key, sessionId, 'entries'],
      queryFn: () => fetchPlanEntries(sessionId),
    }),
  /** Under the plan, so that changing it asks again. */
  watch: (id: string) =>
    queryOptions({ queryKey: [...key, id, 'watch'], queryFn: () => fetchPlanWatch(id) }),
  /** The pyramid runs of a session's entries: under the plan, which a log refreshes. */
  pyramidRuns: (sessionId: string) =>
    queryOptions({
      queryKey: [...key, sessionId, 'pyramid-runs'],
      queryFn: () => fetchPyramidRuns(sessionId),
    }),
}
