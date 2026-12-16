import { queryOptions } from '@tanstack/react-query'
import { apiClient } from './client'
import type { components } from './schema'

/** News the admins wrote for everyone (#225), shown in the header's notifications. */
export type Announcement = components['schemas']['AnnouncementBody']

/** The announcements showing now, newest first; signed in, less the ones dismissed. */
export const fetchAnnouncements = async (): Promise<Announcement[]> =>
  (await apiClient.get('shared.announcements').json<Announcement[] | null>()) ?? []

/** Dismisses an announcement on every device the user signs in on. */
export const dismissAnnouncement = async (id: string): Promise<void> => {
  await apiClient.put(`announcements/${id}/dismissed`)
}

const key = ['announcements'] as const

export const announcementQueries = {
  all: () => key,
  live: () =>
    queryOptions({
      queryKey: [...key, 'live'],
      queryFn: fetchAnnouncements,
      // Looked at again now and then, so one published while the app is
      // open turns up without a reload.
      refetchInterval: 30 * 60 * 1000,
    }),
}
