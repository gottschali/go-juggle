import { queryOptions } from '@tanstack/react-query'
import { apiClient } from './client'
import type { components } from './schema'

export type AdminStats = components['schemas']['AdminStatsBody']
export type AdminUser = components['schemas']['AdminUserBody']
export type AdminFeedback = components['schemas']['AdminFeedbackBody']

export const fetchAdminStats = async (): Promise<AdminStats> =>
  apiClient.get('admin/stats').json<AdminStats>()

export const fetchAdminUsers = async (q: string): Promise<AdminUser[]> =>
  apiClient.get('admin/users', { searchParams: { q } }).json<AdminUser[]>()

export const setUserBanned = async (id: string, banned: boolean): Promise<void> => {
  if (banned) await apiClient.put(`admin/users/${id}/ban`)
  else await apiClient.delete(`admin/users/${id}/ban`)
}

/** Gives the account a new random password, returned only this once. */
export const resetUserPassword = async (id: string): Promise<string> =>
  (await apiClient.post(`admin/users/${id}/password-reset`).json<{ password: string }>()).password

/** What people sent, newest first: the open messages, and the resolved ones too if asked. */
export const fetchAdminFeedback = async (resolved: boolean): Promise<AdminFeedback[]> =>
  (await apiClient
    .get('admin/feedback', { searchParams: { resolved } })
    .json<AdminFeedback[] | null>()) ?? []

export const setFeedbackResolved = async (id: string, resolved: boolean): Promise<void> => {
  if (resolved) await apiClient.put(`admin/feedback/${id}/resolved`)
  else await apiClient.delete(`admin/feedback/${id}/resolved`)
}

const key = ['admin'] as const

export const adminQueries = {
  all: () => key,
  stats: () => queryOptions({ queryKey: [...key, 'stats'], queryFn: fetchAdminStats }),
  users: (q: string) =>
    queryOptions({ queryKey: [...key, 'users', q], queryFn: () => fetchAdminUsers(q) }),
  feedback: (resolved: boolean) =>
    queryOptions({
      queryKey: [...key, 'feedback', resolved],
      queryFn: () => fetchAdminFeedback(resolved),
    }),
}
