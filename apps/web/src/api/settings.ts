import { queryOptions } from '@tanstack/react-query'
import { apiClient } from './client'
import type { Settings } from './types'

/** The current user's settings (defaults for any they never changed). */
export const fetchSettings = async (): Promise<Settings> =>
  apiClient.get('common:settings').json<Settings>()

/** Changes the given settings and returns them all. */
export const updateSettings = async (patch: Partial<Settings>): Promise<Settings> =>
  apiClient.patch('settings', { json: patch }).json<Settings>()

const key = ['settings'] as const

export const settingsQueries = {
  all: () => key,
  current: () => queryOptions({ queryKey: key, queryFn: fetchSettings }),
}
