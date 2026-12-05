import { queryOptions } from '@tanstack/react-query'
import { apiClient } from './client'
import type { components } from './schema'

export type Achievement = components['schemas']['AchievementContent']
export type AchievementCandidate = components['schemas']['AchievementCandidateBody']
type AchievementShare = components['schemas']['AchievementShareBody']

export const fetchLogAchievements = (id: string) =>
  apiClient.get(`practice-logs/${id}/achievements`).json<AchievementCandidate[]>()

export const fetchMarkedGoalAchievement = (id: string) =>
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

export const revokeAchievementShare = async (token: string) => {
  await apiClient.delete(`achievement-shares/${encodeURIComponent(token)}`)
}

const key = ['achievements'] as const
export const achievementQueries = {
  all: () => key,
  share: (token: string) =>
    queryOptions({
      queryKey: [...key, 'share', token],
      queryFn: () =>
        apiClient.get(`achievement-shares/${encodeURIComponent(token)}`).json<AchievementShare>(),
      retry: false,
      gcTime: 0,
    }),
}
