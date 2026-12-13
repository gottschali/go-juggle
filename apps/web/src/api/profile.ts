import { queryOptions } from '@tanstack/react-query'
import { apiClient } from './client'
import { deviceLocation, deviceLocationPermission } from '../lib/deviceLocation'
import type { components } from './schema'
import { signedInRead } from '../lib/session'

export type ProfilePreferences = components['schemas']['ProfilePreferences']
export type ProfileSettings = components['schemas']['ProfileSettingsBody']
export type Highlights = components['schemas']['ProfileHighlightsBody']
export type PublicProfile = components['schemas']['PublicProfileBody']
export type PracticeMapPoint = components['schemas']['PointBody']
type SessionPoint = components['schemas']['SessionPointBody']

const key = ['profile'] as const
const fetchProfileSettings = () => apiClient.get('profile').json<ProfileSettings>()

export const profileQueries = {
  all: () => key,
  settings: () =>
    queryOptions({
      queryKey: [...key, 'settings'],
      queryFn: fetchProfileSettings,
    }),
  highlights: () =>
    queryOptions({
      queryKey: [...key, 'highlights'],
      queryFn: () => apiClient.get('stats/highlights').json<Highlights>(),
      refetchInterval: (query) => (query.state.data?.badgesPending ? 2000 : false),
    }),
  public: (username: string) =>
    queryOptions({
      queryKey: [...key, 'public', username],
      queryFn: () =>
        apiClient.get(`profiles/${encodeURIComponent(username)}`).json<PublicProfile>(),
      retry: false,
      gcTime: 0,
    }),
  announcements: (userId: string | undefined) =>
    queryOptions({
      queryKey: [...key, 'announcements', userId],
      queryFn: () => apiClient.get('profile/badges/announcements').json<string[]>(),
      enabled: Boolean(userId),
      refetchInterval: 10_000,
    }),
  map: () =>
    queryOptions({
      queryKey: [...key, 'map'],
      queryFn: signedInRead([], () => apiClient.get('profile/map').json<SessionPoint[]>()),
    }),
}

export const saveProfile = (profile: ProfilePreferences) =>
  apiClient.put('profile', { json: profile }).json<ProfileSettings>()

export const claimBadgeAnnouncements = (badges: string[]) =>
  apiClient.post('profile/badges/announcements', { json: { badges } }).json<string[]>()

export const setProfileVisibility = (publicProfile: boolean) =>
  apiClient.put('profile/visibility', { json: { public: publicProfile } }).json<ProfileSettings>()

export const setSessionCoordinates = async (
  id: string,
  point: PracticeMapPoint | null,
  automatic = false,
) => {
  await apiClient.put(`practice-sessions/${id}/coordinates`, { json: { ...point, automatic } })
}

/** Optional location capture must never prevent an online session from starting. */
export async function captureSessionLocation(id: string) {
  try {
    const settings = await fetchProfileSettings()
    if (!settings.autoLocation) return
    if ((await deviceLocationPermission()) === 'granted') {
      await setSessionCoordinates(id, await deviceLocation(), true)
    }
  } catch {
    // A denied or unavailable location can still be set in the session editor.
  }
}
