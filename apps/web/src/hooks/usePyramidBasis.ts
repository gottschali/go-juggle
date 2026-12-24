import { useQuery } from '@tanstack/react-query'
import { trickQueries } from '../api/tricks'
import type { Trick } from '../api/types'

/**
 * What a trick's pyramid is laid out from: its props (one catch per prop at
 * the least) and the best catches run in its logs, null before any.
 */
export function usePyramidBasis(trick: Trick | undefined) {
  const stats = useQuery({ ...trickQueries.stats(trick?.id ?? ''), enabled: !!trick })
  const bests = (stats.data ?? [])
    .filter((s) => s.metric === 'catches' && s.best !== null)
    .map((s) => s.best!)
  return {
    props: Math.max(1, trick?.props ?? 1),
    best: bests.length > 0 ? Math.max(...bests) : null,
    loading: stats.isLoading,
  }
}
