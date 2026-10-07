// The PLZ Challenge: juggling every Swiss postal code that is a siteswap,
// tracked as an ordinary project of goals (one per postal code) rather than
// anything PLZ-specific in the database. The project is found by name, so
// a user who never starts the challenge has nothing extra.

import type { Goal, Project } from '../api/types'
import { groupBySiteswap, type PlzEntry } from './plzData'

export const PLZ_CHALLENGE_NAME = 'PLZ Challenge'

export const PLZ_CHALLENGE_DESCRIPTION =
  'Juggle every Swiss postal code that is a valid siteswap. Each goal is a qualify of one postal code: twice as many catches as it has balls.'

/** A postal code's goal: a qualify, every ball caught twice. */
export const plzGoalTarget = (entry: PlzEntry) => 2 * entry.balls

/** The user's challenge project, if they started one. */
export const findChallenge = (projects: Project[] | undefined): Project | undefined =>
  projects?.find((p) => p.name === PLZ_CHALLENGE_NAME)

/** The challenge's goals by the siteswap (postal code) of their trick. */
export function goalsByNotation(project: Project | undefined): Map<string, Goal> {
  const byNotation = new Map<string, Goal>()
  for (const goal of project?.goals ?? []) {
    const notation = goal.trick.siteswap
    // A postal code with several goals counts as done once any one is.
    if (notation && (!byNotation.has(notation) || goal.achieved)) byNotation.set(notation, goal)
  }
  return byNotation
}

/**
 * done: the postal code's own goal is achieved. partial: it isn't, but a
 * rotation of it is (another postal code with the same normalized
 * siteswap), so the pattern itself has been juggled. open: neither.
 */
export type PlzStatus = 'done' | 'partial' | 'open'

/** Every entry's status, from the notations whose goal is achieved. */
export function plzStatuses(entries: PlzEntry[], achieved: Set<string>): Map<string, PlzStatus> {
  const statuses = new Map<string, PlzStatus>()
  for (const group of groupBySiteswap(entries)) {
    const anyDone = group.entries.some((e) => achieved.has(e.plz))
    for (const e of group.entries) {
      statuses.set(e.plz, achieved.has(e.plz) ? 'done' : anyDone ? 'partial' : 'open')
    }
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

export function challengeStats(entries: PlzEntry[], statuses: Map<string, PlzStatus>): ChallengeStats {
  const total = entries.length
  let done = 0
  let partial = 0
  for (const e of entries) {
    const status = statuses.get(e.plz)
    if (status === 'done') done++
    else if (status === 'partial') partial++
  }
  const pct = (n: number) => (total === 0 ? 0 : Math.round((n / total) * 100))
  return { total, done, partial, percentDone: pct(done), percentAny: pct(done + partial) }
}
