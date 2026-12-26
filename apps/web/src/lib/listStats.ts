import i18next from 'i18next'
import type { TrickList } from '../api/types'
import { countOf } from './noun'

/** "1/3 goals achieved", or "" for a list without goals. */
function goalStats(list: TrickList): string {
  if (list.goals.length === 0) return ''
  const achieved = list.goals.filter((g) => g.achieved).length
  return i18next.t('lists.achievedCountGoals', { count: list.goals.length, achieved })
}

/**
 * "12 tricks · 1/3 goals achieved · saved or copied by 4 people", leaving out zero
 * counts other than tricks, and the tricks too when `withTricks` is false (the
 * list's own page, whose batch actions say how many there are).
 */
export function listStats(list: TrickList, withTricks = true, withReach = true): string {
  const parts = withTricks ? [countOf('trick', list.itemCount)] : []
  const goals = goalStats(list)
  if (goals) parts.push(goals)
  if (!withReach) return parts.join(' · ')
  const reach = listReach(list)
  if (reach > 0) parts.push(i18next.t('lists.reachCount', { count: reach }))
  return parts.join(' · ')
}

/** How many people use a list: saved it, or made their own copy. */
export const listReach = (list: TrickList) => list.followerCount + list.forkCount
