// Place challenges: juggling every entry of a dataset of places whose
// number is a siteswap (a postal code, a mountain's height) at that place.
// A challenge is an ordinary trick list of custom goals, one per entry,
// each on the user's trick for its pattern. A custom goal is only ever
// ticked off by hand, so practising the pattern somewhere else doesn't
// complete it. The list is found by name, and an entry's goal by its
// text, so a user who never starts a challenge has nothing extra.

import type { Goal, TrickList } from '../api/types'
import { isStatGoal } from './goals'

export interface ChallengeSpec {
  /** The list's name, by which it is found. */
  name: string
  description: string
  /** Starts every goal's text, followed by the entry's key. */
  goalPrefix: string
}

/** One place of a challenge. */
export interface ChallengeEntry {
  /** The number as written, which is the siteswap juggled (1663). */
  key: string
  /** Its canonical rotation (6631): entries sharing one are the same pattern. */
  pattern: string
  /** The place, e.g. "Gruyères" or "Bachtel". */
  place: string
}

/** An entry's goal text, e.g. "PLZ Challenge 1663: Gruyères". */
export const challengeGoalText = (spec: ChallengeSpec, entry: ChallengeEntry) =>
  `${spec.goalPrefix} ${entry.key}: ${entry.place}`

/** The key a goal of the challenge is for, from its text. */
export function challengeGoalKey(spec: ChallengeSpec, goal: Goal): string | undefined {
  if (isStatGoal(goal)) {
    // Before challenges used custom goals: a catch goal on the trick for the key.
    return goal.trick.siteswap ?? undefined
  }
  const prefix = `${spec.goalPrefix} `
  if (!goal.description?.startsWith(prefix)) return undefined
  return goal.description.slice(prefix.length).split(':')[0].trim() || undefined
}

/** The user's list for spec, if they started one. */
export const findChallenge = (
  spec: ChallengeSpec,
  lists: TrickList[] | undefined,
): TrickList | undefined => lists?.find((l) => l.owned && l.name === spec.name)

/**
 * Stat goals left on the list from before challenges used custom goals:
 * practice anywhere meets them, so they should be switched.
 */
export const legacyChallengeGoals = (list: TrickList | undefined): Goal[] =>
  (list?.goals ?? []).filter((g) => isStatGoal(g))

/** The challenge's goals by their entry's key. */
export function goalsByKey(spec: ChallengeSpec, list: TrickList | undefined): Map<string, Goal> {
  const byKey = new Map<string, Goal>()
  for (const goal of list?.goals ?? []) {
    const key = challengeGoalKey(spec, goal)
    // A key with several goals counts as done once any one is.
    if (key && (!byKey.has(key) || goal.achieved)) byKey.set(key, goal)
  }
  return byKey
}

/**
 * done: the entry's own goal is achieved. partial: it isn't, but the goal
 * of another entry with the same pattern is, so the pattern itself has
 * been juggled. open: neither.
 */
export type ChallengeStatus = 'done' | 'partial' | 'open'

/** Every entry's status, from the keys whose goal is achieved. */
export function challengeStatuses(
  entries: ChallengeEntry[],
  achieved: Set<string>,
): Map<string, ChallengeStatus> {
  const done = new Set(entries.filter((e) => achieved.has(e.key)).map((e) => e.pattern))
  const statuses = new Map<string, ChallengeStatus>()
  for (const e of entries) {
    statuses.set(e.key, achieved.has(e.key) ? 'done' : done.has(e.pattern) ? 'partial' : 'open')
  }
  return statuses
}

export interface ChallengeStats {
  total: number
  done: number
  partial: number
  /** Share done, 0 to 100. */
  percentDone: number
  /** Share done or partially done, 0 to 100. */
  percentAny: number
}

export function challengeStats(
  entries: ChallengeEntry[],
  statuses: Map<string, ChallengeStatus>,
): ChallengeStats {
  const total = entries.length
  let done = 0
  let partial = 0
  for (const e of entries) {
    const status = statuses.get(e.key)
    if (status === 'done') done++
    else if (status === 'partial') partial++
  }
  const pct = (n: number) => (total === 0 ? 0 : Math.round((n / total) * 100))
  return { total, done, partial, percentDone: pct(done), percentAny: pct(done + partial) }
}
