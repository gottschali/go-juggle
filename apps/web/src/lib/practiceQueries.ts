import type { QueryClient } from '@tanstack/react-query'

/** Refreshes everything computed from a trick's practice logs after one is added or removed. */
export function invalidatePracticeData(queryClient: QueryClient, trickId: string) {
  queryClient.invalidateQueries({ queryKey: ['trick-stats', trickId] })
  queryClient.invalidateQueries({ queryKey: ['trick-logs', trickId] })
  queryClient.invalidateQueries({ queryKey: ['least-recent'] })
  queryClient.invalidateQueries({ queryKey: ['tricks-least-recent'] })
  // Goals (and the projects made of them) measure progress from logs.
  queryClient.invalidateQueries({ queryKey: ['goals'] })
  queryClient.invalidateQueries({ queryKey: ['projects'] })
  queryClient.invalidateQueries({ queryKey: ['project'] })
  queryClient.invalidateQueries({ queryKey: ['activity'] })
  queryClient.invalidateQueries({ queryKey: ['stats-summary'] })
  queryClient.invalidateQueries({ queryKey: ['all-logs'] })
}
