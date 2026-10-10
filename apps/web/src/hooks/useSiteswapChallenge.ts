import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { fetchProjects } from '../api/projects'
import type { Goal, Project } from '../api/types'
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
  project: Project | undefined
  /** Catch goals from before challenges were ticked off by hand. */
  legacyGoals: Goal[]
  status: (key: string) => ChallengeStatus
  goal: (key: string) => Goal | undefined
  stats: ChallengeStats
}

/**
 * The state of the challenge spec over entries, from the user's project
 * of that name: an entry is done when its goal is ticked off, and partly
 * done when the goal of another entry with the same pattern is.
 */
export function useSiteswapChallenge(spec: ChallengeSpec, entries: ChallengeEntry[]): SiteswapChallenge {
  const me = useCurrentUser()
  const loggedIn = Boolean(me.data)
  const projectsQuery = useQuery({ queryKey: ['projects'], queryFn: fetchProjects, enabled: loggedIn })
  const project = findChallenge(spec, projectsQuery.data)
  const goals = useMemo(() => goalsByKey(spec, project), [spec, project])
  const statuses = useMemo(() => {
    const achieved = new Set([...goals].filter(([, g]) => g.achieved).map(([key]) => key))
    return challengeStatuses(entries, achieved)
  }, [entries, goals])
  const stats = useMemo(() => challengeStats(entries, statuses), [entries, statuses])
  const legacyGoals = useMemo(() => legacyChallengeGoals(project), [project])
  return {
    spec,
    entries,
    loggedIn,
    project,
    legacyGoals,
    status: (key) => statuses.get(key) ?? 'open',
    goal: (key) => goals.get(key),
    stats,
  }
}
