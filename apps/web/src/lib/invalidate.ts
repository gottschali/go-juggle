import type { QueryClient } from '@tanstack/react-query'
import { goalQueries } from '../api/goals'
import { listQueries } from '../api/lists'
import { planQueries } from '../api/plans'
import { profileQueries } from '../api/profile'
import { practiceQueries } from '../api/practice'
import { reviewQueries } from '../api/reviews'
import { statsQueries } from '../api/stats'
import { templateQueries } from '../api/templates'
import { trickQueries } from '../api/tricks'

/**
 * The cross-domain refreshes: one change to the practice log moves numbers
 * on half a dozen screens, so the work of listing them is done once here
 * rather than at each mutation. Each entry is a subtree key from an
 * `api/*` factory, which covers every read under it.
 */

/**
 * Refreshes what a session's or routine's training constraints
 * change: the plan, session or routine carrying them, and the suggestions
 * and review queue that keep to them.
 */
export function invalidateConstraints(queryClient: QueryClient) {
  for (const queryKey of [
    planQueries.all(),
    practiceQueries.sessions().queryKey,
    templateQueries.all(),
    reviewQueries.all(),
    trickQueries.allLeastRecent(),
  ]) {
    queryClient.invalidateQueries({ queryKey })
  }
}

/** Refreshes the library, pickers, and the review queue after an archive change. */
export function invalidateTrickLibrary(queryClient: QueryClient) {
  for (const queryKey of [trickQueries.all(), reviewQueries.all()]) {
    void queryClient.invalidateQueries({ queryKey })
  }
}

/** Refreshes everything computed from a trick's practice logs after one is added or removed. */
export function invalidatePracticeData(queryClient: QueryClient, trickId: string) {
  for (const queryKey of [
    // The trick's stats, logs, pattern and rate (a run logged both ways
    // moves its catches-per-minute), and its place in the
    // least-recently-practised order.
    trickQueries.allForTrick(trickId),
    trickQueries.allLeastRecent(),
    trickQueries.allPracticeMatches(),
    // Goals (and the lists they sit on) measure progress from logs.
    goalQueries.all(),
    listQueries.all(),
    // The summary counts and the activity calendar.
    statsQueries.all(),
    profileQueries.all(),
    practiceQueries.allLogs(),
    // A plan entry's progress against its bar is read from the session's
    // logs on every request, so a log changes every open plan.
    planQueries.all(),
  ]) {
    queryClient.invalidateQueries({ queryKey })
  }
}

/**
 * Refreshes what ending a session changes: the session itself, the
 * activity calendar, and the review schedules, since the derived grading
 * runs when the session ends.
 */
export function invalidateSessionEnd(queryClient: QueryClient) {
  for (const queryKey of [
    practiceQueries.sessions().queryKey,
    statsQueries.allActivity(),
    profileQueries.all(),
    planQueries.all(),
    reviewQueries.all(),
    trickQueries.allLeastRecent(),
  ]) {
    queryClient.invalidateQueries({ queryKey })
  }
}

/**
 * Refreshes what a practice write may have changed, for one sent after the
 * user's action (a queued write that went out on reconnect), when the trick
 * it touched is not at hand: the sessions and logs, tricks, goals, lists,
 * stats and plans. Prefer `invalidatePracticeData` where the trick is known.
 */
export function invalidateQueuedPractice(queryClient: QueryClient) {
  for (const queryKey of [
    practiceQueries.all(),
    trickQueries.all(),
    goalQueries.all(),
    listQueries.all(),
    statsQueries.all(),
    profileQueries.all(),
    planQueries.all(),
  ]) {
    queryClient.invalidateQueries({ queryKey })
  }
}

/**
 * Refreshes what a recorded session changes when it is imported, its runs are
 * sorted or a new best is confirmed: logs of any trick, and the reviews they
 * grade.
 */
export function invalidateRecording(queryClient: QueryClient) {
  invalidateQueuedPractice(queryClient)
  void queryClient.invalidateQueries({ queryKey: reviewQueries.all() })
}

/**
 * Refetches what shows a goal: the goal lists (a trick's and the
 * profile's), the trick lists the goals sit on, and the activity
 * heatmap's achievements.
 */
export function invalidateGoals(queryClient: QueryClient) {
  for (const queryKey of [goalQueries.all(), listQueries.all(), statsQueries.allActivity()]) {
    queryClient.invalidateQueries({ queryKey })
  }
}

/**
 * Refetches everything after a login or a logout. Every read is scoped to
 * the signed-in user, so the whole cache goes stale at once; that is also
 * why the lists query does not carry the login state in its key.
 */
export function invalidateSession(queryClient: QueryClient) {
  queryClient.invalidateQueries()
}
