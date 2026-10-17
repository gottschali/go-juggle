import { apiClient } from './client'
import type { TrickRate } from './types'

/**
 * A trick's catches-per-minute rate: what converts a duration into a
 * catch count and back (#203). The server resolves it from three places,
 * in order of authority: a rate the user set by hand, the rate their own
 * both-ways runs show, and the pattern's own rate.
 */
export const fetchTrickRate = async (trickId: string): Promise<TrickRate> =>
  apiClient.get(`tricks/${trickId}/rate`).json<TrickRate>()

/** Sets the user's own rate for a trick, overriding the other two. */
export const setTrickRate = async (trickId: string, catchesPerMinute: number): Promise<TrickRate> =>
  apiClient.put(`tricks/${trickId}/rate`, { json: { catchesPerMinute } }).json<TrickRate>()

/** Drops the hand-set rate, falling back to the measured or pattern one. */
export const clearTrickRate = async (trickId: string): Promise<TrickRate> =>
  apiClient.delete(`tricks/${trickId}/rate`).json<TrickRate>()
