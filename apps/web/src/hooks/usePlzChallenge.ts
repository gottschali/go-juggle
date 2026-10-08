import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { fetchProjects } from '../api/projects'
import type { Goal, Project } from '../api/types'
import {
  challengeStats,
  findChallenge,
  goalsByNotation,
  plzStatuses,
  type ChallengeStats,
  type PlzStatus,
} from '../lib/plzChallenge'
import type { PlzEntry } from '../lib/plzData'
import { useCurrentUser } from './useCurrentUser'

/** Where the page stands in the challenge, shared by the map, table, and bar. */
export interface PlzChallenge {
  /** Whether a user is logged in; the challenge needs an account. */
  loggedIn: boolean
  project: Project | undefined
  status: (plz: string) => PlzStatus
  goal: (plz: string) => Goal | undefined
  stats: ChallengeStats
}

/**
 * The challenge state for entries, from the user's "PLZ Challenge" project:
 * a postal code is done when its goal is achieved, and partly done when a
 * rotation of it is.
 */
export function usePlzChallenge(entries: PlzEntry[]): PlzChallenge {
  const me = useCurrentUser()
  const loggedIn = Boolean(me.data)
  const projectsQuery = useQuery({ queryKey: ['projects'], queryFn: fetchProjects, enabled: loggedIn })
  const project = findChallenge(projectsQuery.data)
  const goals = useMemo(() => goalsByNotation(project), [project])
  const statuses = useMemo(() => {
    const achieved = new Set([...goals].filter(([, g]) => g.achieved).map(([notation]) => notation))
    return plzStatuses(entries, achieved)
  }, [entries, goals])
  const stats = useMemo(() => challengeStats(entries, statuses), [entries, statuses])
  return {
    loggedIn,
    project,
    status: (plz) => statuses.get(plz) ?? 'open',
    goal: (plz) => goals.get(plz),
    stats,
  }
}

