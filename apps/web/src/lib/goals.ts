import type { Goal, Metric } from '../api/types'
import { formatDuration } from './duration'
import { sideLabel } from './handSide'

/** A goal in words, e.g. "best ≥ 100 catches", "total ≥ 1h 00m 00s" or "best ≥ 20 catches, left". */
export function goalSummary(goal: Pick<Goal, 'stat' | 'comparator' | 'target' | 'metric'> & { side?: Goal['side'] }): string {
  const op = goal.comparator === 'gte' ? '≥' : '≤'
  const side = goal.side ? `, ${sideLabel(goal.side).toLowerCase()}` : ''
  if (goal.metric === 'duration') return `${goal.stat} ${op} ${formatDuration(goal.target)}${side}`
  return `${goal.stat} ${op} ${goal.target} ${goal.metric}${side}`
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
    presets.push({ id: 'flash', label: `Flash (${props} catches)`, metric: 'catches', target: props, ...best })
    presets.push({ id: 'qualify', label: `Qualify (${2 * props} catches)`, metric: 'catches', target: 2 * props, ...best })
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
      !g.side && g.metric === preset.metric && g.stat === preset.stat && g.comparator === preset.comparator && g.target === preset.target,
  )
}

export type GoalOrder = 'progress' | 'completion' | 'name' | 'added'

export const goalOrderOptions: { value: GoalOrder; label: string }[] = [
  { value: 'progress', label: 'In progress first' },
  { value: 'completion', label: 'Completion' },
  { value: 'name', label: 'Trick' },
  { value: 'added', label: 'Added' },
]

function trickName(goal: Pick<Goal, 'trick'>): string {
  return goal.trick.name ?? goal.trick.siteswap ?? ''
}

/**
 * goals in the given order. progress puts the open goals first, closest to
 * done at the top, then the achieved ones; completion is simply closest to
 * done first, achieved included; added keeps the given order.
 */
export function sortGoals<G extends Pick<Goal, 'achieved' | 'progress' | 'trick'>>(goals: G[], order: GoalOrder): G[] {
  const sorted = [...goals]
  switch (order) {
    case 'progress':
      return sorted.sort((a, b) => Number(a.achieved) - Number(b.achieved) || b.progress - a.progress)
    case 'completion':
      return sorted.sort((a, b) => b.progress - a.progress)
    case 'name':
      return sorted.sort((a, b) => trickName(a).localeCompare(trickName(b), undefined, { numeric: true }))
    case 'added':
      return sorted
  }
}
