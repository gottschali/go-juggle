import { queryOptions } from '@tanstack/react-query'
import { apiClient } from './client'
import type { components } from './schema'

export type Achievement = components['schemas']['AchievementContent']
export type AchievementCandidate = components['schemas']['AchievementCandidateBody']
type AchievementShare = components['schemas']['AchievementShareBody']

export const fetchLogAchievements = (id: string) =>
  apiClient.get(`practice-logs/${id}/achievements`).json<AchievementCandidate[]>()

/** A goal as sharing it would show it: reached, or its progress so far. */
export const fetchGoalAchievement = (id: string) =>
  apiClient.get(`goals/${id}/achievement`).json<AchievementCandidate>()

export const createAchievementShare = (candidate: AchievementCandidate) =>
  apiClient
    .post('achievement-shares', {
      json: {
        sourceId: candidate.sourceId,
        kind: candidate.content.kind === 'record' ? candidate.content.metric : 'goal',
      },
    })
    .json<{ token: string }>()

const key = ['achievements'] as const
export const achievementQueries = {
  all: () => key,
  goal: (id: string) =>
    queryOptions({
      queryKey: [...key, 'goal', id],
      queryFn: () => fetchGoalAchievement(id),
      gcTime: 0,
    }),
  share: (token: string) =>
    queryOptions({
      queryKey: [...key, 'share', token],
      queryFn: () =>
        apiClient.get(`achievement-shares/${encodeURIComponent(token)}`).json<AchievementShare>(),
      retry: false,
      gcTime: 0,
    }),
}
