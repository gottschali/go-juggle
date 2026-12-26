import { useQuery } from '@tanstack/react-query'
import { trickLabel, trickQueries } from '../api/tricks'
import type { PracticeLog, Trick } from '../api/types'
import { noun } from '../lib/noun'

/**
 * The display name of a log's trick, for the prop it was done with: from
 * `known` when the caller's list has the trick, else read from the trick
 * itself (one the user archived, or one past the recency list's limit), and
 * "Trick" while that loads.
 */
export function useTrickName(log: Pick<PracticeLog, 'trickId' | 'prop'>, known?: Trick): string {
  const detail = useQuery({ ...trickQueries.detail(log.trickId), enabled: known === undefined })
  const trick = known ?? detail.data
  return trick ? trickLabel(trick, log.prop) : noun('trick', 1, 'title')
}
