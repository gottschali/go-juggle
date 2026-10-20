import type { QueryClient } from '@tanstack/react-query'
import type { Goal, Metric } from '../api/types'
import { formatDuration, formatMetricValue } from './duration'
import { sideLabel } from './handSide'

/** How long a custom goal's text may be, as the server checks. */
export const MAX_GOAL_DESCRIPTION = 200

type GoalShape = Pick<Goal, 'stat' | 'comparator' | 'target' | 'metric'> & {
  description?: string | null
  side?: Goal['side']
}

/** A stat goal: one on a stat of the trick's logs, which practice can meet. */
export type StatGoal<G extends GoalShape = Goal> = G & {
  metric: Metric
  stat: NonNullable<Goal['stat']>
  comparator: NonNullable<Goal['comparator']>
  target: number
}

/**
 * Whether goal is a stat goal rather than a custom one (a text only its
 * owner ticks off, e.g. "PLZ Challenge 1663: Gruyères").
 */
export const isStatGoal = <G extends GoalShape>(goal: G): goal is StatGoal<G> =>
  goal.metric != null && goal.stat != null && goal.comparator != null && goal.target != null

/**
 * A goal in words, e.g. "best ≥ 100 catches", "total ≥ 1h 00m 00s" or
 * "best ≥ 20 catches, left", or a custom goal's text.
 */
export function goalSummary(goal: GoalShape): string {
  const side = goal.side ? `, ${sideLabel(goal.side).toLowerCase()}` : ''
  if (!isStatGoal(goal)) return `${goal.description ?? ''}${side}`
  const op = goal.comparator === 'gte' ? '≥' : '≤'
  if (goal.metric === 'duration') return `${goal.stat} ${op} ${formatDuration(goal.target)}${side}`
  return `${goal.stat} ${op} ${goal.target} ${goal.metric}${side}`
}

/**
 * Where a stat goal's stat stands, e.g. "57 catches"'s "57", or null for a
 * custom goal and a stat goal without logs.
 */
export function goalCurrent(goal: Goal): string | null {
  if (!isStatGoal(goal) || goal.current == null) return null
  return formatMetricValue(goal.metric, goal.current, goal.stat === 'mean' ? 1 : 0)
}

/** A goal with its trick, e.g. "753: best ≥ 100 catches". */
export function goalLabel(goal: Goal): string {
  const trick = goal.trick.name ?? goal.trick.siteswap ?? 'Trick'
  return `${trick}: ${goalSummary(goal)}`
}

/** A ready-made goal, offered with one click. All are "best ≥ target". */
export interface GoalPreset {
  id: 'flash' | 'qualify' | 'catches100' | 'minute'
  label: string
  metric: Metric
  stat: 'best'
  comparator: 'gte'
  target: number
}

/**
 * The common goals for a trick taking props props: a flash (every prop
 * thrown once, so as many catches as props), a qualify (every prop thrown
 * twice), 100 catches, and a minute. The flash and qualify need the prop
 * count, so they're left out without one.
 */
export function goalPresets(props: number | null | undefined): GoalPreset[] {
  const best = { stat: 'best', comparator: 'gte' } as const
  const presets: GoalPreset[] = []
  if (props && props > 0) {
    presets.push({
      id: 'flash',
      label: `Flash (${props} catches)`,
      metric: 'catches',
      target: props,
      ...best,
    })
    presets.push({
      id: 'qualify',
      label: `Qualify (${2 * props} catches)`,
      metric: 'catches',
      target: 2 * props,
      ...best,
    })
  }
  presets.push({ id: 'catches100', label: '100 catches', metric: 'catches', target: 100, ...best })
  presets.push({ id: 'minute', label: '1 minute', metric: 'duration', target: 60, ...best })
  return presets
}

/** Whether goals already holds a goal equal to preset (which counts both sides). */
export function hasPreset(
  goals: (Pick<Goal, 'metric' | 'stat' | 'comparator' | 'target'> & { side?: Goal['side'] })[],
  preset: GoalPreset,
): boolean {
  return goals.some(
    (g) =>
      !g.side &&
      g.metric === preset.metric &&
      g.stat === preset.stat &&
      g.comparator === preset.comparator &&
      g.target === preset.target,
  )
}

export type GoalOrder = 'progress' | 'completion' | 'name' | 'added' | 'achieved'

export const goalOrderOptions: { value: GoalOrder; label: string }[] = [
  { value: 'progress', label: 'In progress first' },
  { value: 'completion', label: 'Completion' },
  { value: 'achieved', label: 'Achieved' },
  { value: 'name', label: 'Trick' },
  { value: 'added', label: 'Added' },
]

/**
 * When a goal was achieved, for ordering: the day it was ticked off, or
 * for a stat goal the log from which on its logs have met it. Only
 * `GET /goals` works that out, so it is empty elsewhere.
 */
export function goalAchievedOn(goal: AchievedDates): string | null {
  return goal.achievedOn ?? goal.achievedAt ?? null
}

/** The two dates a goal may carry; both are absent on a goal rendered from less than a whole one. */
interface AchievedDates {
  achievedOn?: string | null
  achievedAt?: string | null
}

function trickName(goal: Pick<Goal, 'trick'>): string {
  return goal.trick.name ?? goal.trick.siteswap ?? ''
}

/**
 * goals in the given order. progress puts the open goals first, closest to
 * done at the top, then the achieved ones; completion is simply closest to
 * done first, achieved included; achieved puts the most recently achieved
 * first and the open ones last; added keeps the given order.
 */
export function sortGoals<G extends Pick<Goal, 'achieved' | 'progress' | 'trick'> & AchievedDates>(
  goals: G[],
  order: GoalOrder,
): G[] {
  const sorted = [...goals]
  switch (order) {
    case 'progress':
      return sorted.sort(
        (a, b) => Number(a.achieved) - Number(b.achieved) || b.progress - a.progress,
      )
    case 'completion':
      return sorted.sort((a, b) => b.progress - a.progress)
    case 'achieved':
      return sorted.sort((a, b) => {
        // Open goals, and achieved ones with no date to show, go last.
        const left = goalAchievedOn(a)
        const right = goalAchievedOn(b)
        if (left === right) return 0
        if (left == null) return 1
        if (right == null) return -1
        return right.localeCompare(left)
      })
    case 'name':
      return sorted.sort((a, b) =>
        trickName(a).localeCompare(trickName(b), undefined, { numeric: true }),
      )
    case 'added':
      return sorted
  }
}

/**
 * Refetches what shows a goal: the goal lists (a trick's and the
 * profile's), the trick lists the goals sit on, and the activity
 * heatmap's achievements.
 */
export function invalidateGoals(queryClient: QueryClient) {
  for (const key of ['goals', 'lists', 'list', 'list-entries', 'activity'])
    queryClient.invalidateQueries({ queryKey: [key] })
}
