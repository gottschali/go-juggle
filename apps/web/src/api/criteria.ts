import { queryOptions } from '@tanstack/react-query'
import { HTTPError } from 'ky'
import type { HandSide } from '../lib/handSide'
import { apiClient } from './client'
import type { Bar, Criterion, CriterionSuggestion } from './types'
import { signedInRead } from '../lib/session'

/**
 * A trick's practice criterion: the recurring bar that says what counts
 * as having practiced it ("50 catches"). At most one per trick, and the
 * one spaced repetition reads its grades against, which is why a plan
 * entry's easier override cannot stretch review intervals.
 */

/** Every bar the user has set, for the places that need them all at once. */
export const fetchCriteria = async (): Promise<Criterion[]> =>
  apiClient.get('practice-criteria').json<Criterion[]>()

/** A trick's bar, or null when it has none, which is the usual case. */
export const fetchTrickCriterion = async (trickId: string): Promise<Criterion | null> => {
  try {
    return await apiClient.get(`tricks/${trickId}/criterion`).json<Criterion>()
  } catch (err) {
    if (err instanceof HTTPError && err.response.status === 404) return null
    throw err
  }
}

/** Sets or replaces a trick's bar. The id is used only when the bar is new. */
export const setTrickCriterion = async (
  trickId: string,
  id: string,
  bar: Bar,
): Promise<Criterion> =>
  apiClient.put(`tricks/${trickId}/criterion`, { json: { id, bar } }).json<Criterion>()

export const deleteTrickCriterion = async (trickId: string): Promise<void> => {
  await apiClient.delete(`tricks/${trickId}/criterion`)
}

/**
 * What the bar would be if the user accepted one, read from their own
 * logs and never stored until they do. `bar` is null when there is too
 * little logged to suggest anything.
 */
export const fetchCriterionSuggestion = async (
  trickId: string,
  side?: HandSide,
): Promise<CriterionSuggestion> =>
  apiClient
    .get(`tricks/${trickId}/criterion/suggestion`, { searchParams: { side: side ?? '' } })
    .json<CriterionSuggestion>()

const key = ['practice-criteria'] as const

export const criterionQueries = {
  all: () => key,
  list: () => queryOptions({ queryKey: [...key, 'all'], queryFn: signedInRead([], fetchCriteria) }),
  forTrick: (trickId: string) =>
    queryOptions({
      queryKey: [...key, 'trick', trickId],
      queryFn: () => fetchTrickCriterion(trickId),
    }),
  suggestion: (trickId: string, side?: HandSide) =>
    queryOptions({
      queryKey: [...key, 'suggestion', trickId, side ?? null],
      queryFn: () => fetchCriterionSuggestion(trickId, side),
    }),
}
