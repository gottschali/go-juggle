import { apiClient } from './client'
import type { HandSide } from '../lib/handSide'
import type { Comparator, Goal, GoalStat, Metric } from './types'

/** All of the current user's goals, newest first. */
export const fetchGoals = async (): Promise<Goal[]> => apiClient.get('goals').json<Goal[]>()

export const fetchGoalsForTrick = async (trickId: string): Promise<Goal[]> =>
  apiClient.get('goals', { searchParams: { trickId } }).json<Goal[]>()

export interface CreateGoalInput {
  id: string
  trickId: string
  metric: Metric
  stat: GoalStat
  comparator: Comparator
  target: number
  windowSessions?: number
  deadline?: string
  /** Count only the logs on this hand (one-sided patterns). */
  side?: HandSide
}

export const createGoal = async (input: CreateGoalInput): Promise<Goal> =>
  apiClient.post('goals', { json: input }).json<Goal>()

export const achieveGoal = async (id: string): Promise<Goal> =>
  apiClient.post(`goals/${id}/achieve`).json<Goal>()

export const deleteGoal = async (id: string): Promise<void> => {
  await apiClient.delete(`goals/${id}`)
}

export interface GoalBatchInput {
  metric: Metric
  stat: GoalStat
  comparator: Comparator
  /** A project of the user's to add every goal to. */
  projectId?: string
  /** Each on a trick, or on the user's trick for a siteswap (created if missing). */
  items: { id: string; trickId?: string; siteswap?: string; target: number }[]
}

/**
 * Sets one kind of goal on many tricks at once. A trick that already has an
 * equal goal keeps it instead of getting a duplicate; either way every goal
 * comes back, in item order, and lands in the project if one is given.
 */
export const setGoalBatch = async (input: GoalBatchInput): Promise<Goal[]> =>
  apiClient.post('goals/batch', { json: input, timeout: 60_000 }).json<Goal[]>()
