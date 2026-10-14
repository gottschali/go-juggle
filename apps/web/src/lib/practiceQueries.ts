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
  // A plan entry's progress against its bar is read from the session's
  // logs on every request, so a log changes every open plan.
  queryClient.invalidateQueries({ queryKey: ['plan-entries'] })
}

/**
 * Refreshes what ending a session changes: the session itself, the
 * activity calendar, and the review schedules, since the derived grading
 * runs when the session ends (docs/adr/0002).
 */
export function invalidateSessionEnd(queryClient: QueryClient) {
  queryClient.invalidateQueries({ queryKey: ['practice-sessions'] })
  queryClient.invalidateQueries({ queryKey: ['activity'] })
  queryClient.invalidateQueries({ queryKey: ['plan-entries'] })
  queryClient.invalidateQueries({ queryKey: ['trick-review'] })
  queryClient.invalidateQueries({ queryKey: ['reviews-due'] })
  queryClient.invalidateQueries({ queryKey: ['least-recent'] })
}
