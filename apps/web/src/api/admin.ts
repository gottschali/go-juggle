import { queryOptions } from '@tanstack/react-query'
import { apiClient } from './client'
import type { components } from './schema'

export type AdminStats = components['schemas']['AdminStatsBody']
export type AdminUser = components['schemas']['AdminUserBody']
export type AdminFeedback = components['schemas']['AdminFeedbackBody']
export type AdminAnnouncement = components['schemas']['AdminAnnouncementBody']
export type NewAnnouncement = components['schemas']['AnnouncementCreateBody']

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

/** Every announcement, the latest to publish first: scheduled, live and expired. */
export const fetchAdminAnnouncements = async (): Promise<AdminAnnouncement[]> =>
  (await apiClient.get('admin/announcements').json<AdminAnnouncement[] | null>()) ?? []

/** Announces something to everyone, from its publish time (now if none) on. */
export const createAnnouncement = async (announcement: NewAnnouncement): Promise<void> => {
  await apiClient.post('admin/announcements', { json: announcement })
}

/** Withdraws an announcement: it no longer shows to anyone. */
export const deleteAnnouncement = async (id: string): Promise<void> => {
  await apiClient.delete(`admin/announcements/${id}`)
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
  announcements: () =>
    queryOptions({ queryKey: [...key, 'announcements'], queryFn: fetchAdminAnnouncements }),
}
