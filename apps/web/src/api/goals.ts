import { queryOptions } from '@tanstack/react-query'
import { apiClient } from './client'
import type { Goal, GoalStat, Metric } from './types'
import type { PropKind } from '../lib/props'

/** All of the current user's goals, newest first. */
export const fetchGoals = async (): Promise<Goal[]> => apiClient.get('goals').json<Goal[]>()

export const fetchGoalsForTrick = async (trickId: string): Promise<Goal[]> =>
  apiClient.get('goals', { searchParams: { trickId } }).json<Goal[]>()

/** A goal on a stat of the trick's logs, e.g. best >= 100 catches. */
export interface StatGoalInput {
  metric: Metric
  stat: GoalStat
  target: number
  windowSessions?: number
}

/** A custom goal: a short text that only its owner ticks off. */
export interface CustomGoalInput {
  description: string
}

export type CreateGoalInput = {
  id: string
  trickId: string
  deadline?: string
  /** The hands that must meet the target, with each measured separately when both are required. */
  side?: NonNullable<Goal['side']>
  /** Only the logs that count as this prop count; left out, every log does. */
  prop?: PropKind
  /** A list of the user's the goal belongs to; its trick joins the list. */
  listId?: string
} & (StatGoalInput | CustomGoalInput)

export const createGoal = async (input: CreateGoalInput): Promise<Goal> =>
  apiClient.post('goals', { json: input }).json<Goal>()

/**
 * What editing a goal may change: a stat goal's stat, target and prop, a custom
 * goal's text, and whether it is a milestone. The metric, and so the
 * goal's kind, stays. The server writes the deadline, session window and
 * prop as sent, so pass the goal's own to keep them.
 */
export type UpdateGoalInput = {
  deadline?: string
  windowSessions?: number
  /** Make it a milestone, or a plain goal again; omitted leaves it. */
  milestone?: boolean
} & (
  | (Pick<StatGoalInput, 'stat' | 'target'> & {
      /** Written as sent: left out, every log of the trick counts. */
      prop?: PropKind
    })
  | CustomGoalInput
)

export const updateGoal = async (id: string, input: UpdateGoalInput): Promise<Goal> =>
  apiClient.patch(`goals/${id}`, { json: input }).json<Goal>()

/** Ticks a goal off, now or at achievedAt (an ISO date-time in the past). */
export const achieveGoal = async (id: string, achievedAt?: string): Promise<Goal> => {
  const goal = await apiClient
    .post(`goals/${id}/achieve`, achievedAt ? { json: { achievedAt } } : {})
    .json<Goal>()
  void import('../lib/achievementToast')
    .then(({ celebrateGoal }) => celebrateGoal(goal))
    .catch(() => {})
  return goal
}

/** Takes back a goal's tick. A stat goal its logs meet stays achieved. */
export const unachieveGoal = async (id: string): Promise<Goal> =>
  apiClient.delete(`goals/${id}/achieve`).json<Goal>()

export const deleteGoal = async (id: string): Promise<void> => {
  await apiClient.delete(`goals/${id}`)
}

interface GoalBatchCommon {
  /** A list of the user's to put every goal on; the tricks join the list. */
  listId?: string
  /** Take every other goal off the list; they stay on their tricks. */
  replaceListGoals?: boolean
}

/** Each item is on a trick, or on the user's trick for a siteswap (or a rotation of it), created if missing. */
type BatchItem = { id: string; trickId?: string; siteswap?: string }

export type GoalBatchInput = GoalBatchCommon &
  (
    | {
        metric: Metric
        stat: GoalStat
        items: (BatchItem & { target: number })[]
      }
    | { items: (BatchItem & { description: string })[] }
  )

/**
 * Sets one kind of goal (or custom goals, each with its own text) on many
 * tricks at once. A trick that already has an equal goal keeps it instead of getting a duplicate; either way every goal
 * comes back, in item order, and lands on the list if one is given.
 */
export const setGoalBatch = async (input: GoalBatchInput): Promise<Goal[]> =>
  apiClient.post('goals/batch', { json: input, timeout: 60_000 }).json<Goal[]>()

const key = ['goals'] as const

export const goalQueries = {
  all: () => key,
  list: () => queryOptions({ queryKey: [...key, 'all'], queryFn: fetchGoals }),
  forTrick: (trickId: string) =>
    queryOptions({
      queryKey: [...key, 'trick', trickId],
      queryFn: () => fetchGoalsForTrick(trickId),
    }),
}
