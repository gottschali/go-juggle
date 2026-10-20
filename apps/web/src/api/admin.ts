import { apiClient } from './client'
import type { components } from './schema'

export type AdminStats = components['schemas']['AdminStatsBody']
export type AdminUser = components['schemas']['AdminUserBody']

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
