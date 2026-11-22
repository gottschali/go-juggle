import { useQuery } from '@tanstack/react-query'
import { planQueries } from '../api/plans'

/**
 * The "Up next" queue, which is the user's one undated plan: undefined until
 * the plans have loaded, and for someone who never queued anything (reading
 * the plans does not create it, as `fetchUpNext` does).
 */
export function useUpNextPlan() {
  const plansQuery = useQuery(planQueries.list())
  return plansQuery.data?.find((p) => p.scheduledFor === null)
}
