import { queryOptions } from '@tanstack/react-query'
import { apiClient } from './client'
import type { DueCount, DueTrick, PlanEntry, Review, ReviewGrade } from './types'
import { signedInRead } from '../lib/session'

/**
 * Spaced repetition (#84): when a trick comes back
 * around, the gradings behind that, and the scheduler feeding a plan's
 * review slots. A trick with a criterion is graded automatically when the
 * session ends; one without, or a user who disagrees, grades by hand.
 */

/**
 * The review queue: tricks whose schedule has come due, soonest first.
 * Tricks that have never been graded have no schedule to be due on and
 * come from `fetchLeastRecentlyPracticed`, the staleness tier of the same
 * list.
 */
export const fetchDueReviews = async (limit = 10, sessionId?: string): Promise<DueTrick[]> =>
  apiClient
    .get('practice-reviews/due', { searchParams: { limit, ...(sessionId ? { sessionId } : {}) } })
    .json<DueTrick[]>()

/** How many tricks the review queue holds: the number on the app icon's badge (#104). */
export const fetchDueCount = async (): Promise<DueCount> =>
  apiClient.get('practice-reviews/due-count').json<DueCount>()

/** A trick's schedule and the gradings behind it, newest first. */
export const fetchTrickReview = async (trickId: string, history = 20): Promise<Review> =>
  apiClient.get(`tricks/${trickId}/review`, { searchParams: { history } }).json<Review>()

/** Grading by hand: for a trick with no bar to read a grade from, and for a user who disagrees with the derived one. */
export const gradeTrick = async (
  trickId: string,
  id: string,
  grade: ReviewGrade,
): Promise<Review> =>
  apiClient.post(`tricks/${trickId}/review/grade`, { json: { id, grade } }).json<Review>()

/** Takes a trick out of review, or puts it back. Per user, which is why it is not a tag. */
export const setReviewOptedOut = async (trickId: string, optedOut: boolean): Promise<Review> =>
  apiClient.put(`tricks/${trickId}/review/opt-out`, { json: { optedOut } }).json<Review>()

/**
 * Fills a plan's review slots from the due queue, which is asked for
 * rather than automatic: proposing entries is the scheduler's job,
 * deciding is not. Tricks the plan already names are passed over, and
 * slots left over when the queue runs dry stay empty.
 */
export const fillReviewSlots = async (sessionId: string): Promise<PlanEntry[]> =>
  apiClient.post(`practice-sessions/${sessionId}/plan/fill-review-slots`).json<PlanEntry[]>()

const key = ['reviews'] as const

export const reviewQueries = {
  /** Every review read: a grade changes both the queue and the trick's schedule. */
  all: () => key,
  /** The due queue; with a session id, kept to that session's training constraints. */
  due: (limit: number, sessionId?: string) =>
    queryOptions({
      queryKey: [...key, 'due', limit, sessionId ?? null],
      queryFn: signedInRead([], () => fetchDueReviews(limit, sessionId)),
    }),
  dueCount: () => queryOptions({ queryKey: [...key, 'due-count'], queryFn: fetchDueCount }),
  forTrick: (trickId: string, history = 20) =>
    queryOptions({
      queryKey: [...key, 'trick', trickId, history],
      queryFn: () => fetchTrickReview(trickId, history),
    }),
}
