import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { fetchLists } from '../api/lists'
import type { Goal, TrickList } from '../api/types'
import {
  challengeStats,
  challengeStatuses,
  findChallenge,
  goalsByKey,
  legacyChallengeGoals,
  type ChallengeEntry,
  type ChallengeSpec,
  type ChallengeStats,
  type ChallengeStatus,
} from '../lib/siteswapChallenge'
import { useCurrentUser } from './useCurrentUser'

/** Where the page stands in a challenge, shared by its map, table, and bar. */
export interface SiteswapChallenge {
  spec: ChallengeSpec
  entries: ChallengeEntry[]
  /** Whether a user is logged in; a challenge needs an account. */
  loggedIn: boolean
  list: TrickList | undefined
  /** Catch goals from before challenges were ticked off by hand. */
  legacyGoals: Goal[]
  status: (key: string) => ChallengeStatus
  goal: (key: string) => Goal | undefined
  stats: ChallengeStats
}

/**
 * The state of the challenge spec over entries, from the user's list of
 * that name: an entry is done when its goal is ticked off, and partly
 * done when the goal of another entry with the same pattern is.
 */
export function useSiteswapChallenge(
  spec: ChallengeSpec,
  entries: ChallengeEntry[],
): SiteswapChallenge {
  const me = useCurrentUser()
  const loggedIn = Boolean(me.data)
  const listsQuery = useQuery({
    queryKey: ['lists', loggedIn],
    queryFn: fetchLists,
    enabled: loggedIn,
  })
  const list = findChallenge(spec, listsQuery.data)
  const goals = useMemo(() => goalsByKey(spec, list), [spec, list])
  const statuses = useMemo(() => {
    const achieved = new Set([...goals].filter(([, g]) => g.achieved).map(([key]) => key))
    return challengeStatuses(entries, achieved)
  }, [entries, goals])
  const stats = useMemo(() => challengeStats(entries, statuses), [entries, statuses])
  const legacyGoals = useMemo(() => legacyChallengeGoals(list), [list])
  return {
    spec,
    entries,
    loggedIn,
    list,
    legacyGoals,
    status: (key) => statuses.get(key) ?? 'open',
    goal: (key) => goals.get(key),
    stats,
  }
}
