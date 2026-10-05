import { apiClient } from './client'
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
}

export const createGoal = async (input: CreateGoalInput): Promise<Goal> =>
  apiClient.post('goals', { json: input }).json<Goal>()

export const achieveGoal = async (id: string): Promise<Goal> =>
  apiClient.post(`goals/${id}/achieve`).json<Goal>()

export const deleteGoal = async (id: string): Promise<void> => {
  await apiClient.delete(`goals/${id}`)
}
