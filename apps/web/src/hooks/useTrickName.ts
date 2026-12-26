import { useQuery } from '@tanstack/react-query'
import { trickLabel, trickQueries } from '../api/tricks'
import { noun } from '../lib/noun'

/**
 * A trick's display name: `known` when the caller's list has it, else read
 * from the trick itself (one the user archived, or one past the recency
 * list's limit), and "Trick" while that loads.
 */
export function useTrickName(trickId: string, known?: string): string {
  const detail = useQuery({ ...trickQueries.detail(trickId), enabled: known === undefined })
  return known ?? (detail.data ? trickLabel(detail.data) : noun('trick', 1, 'title'))
}
