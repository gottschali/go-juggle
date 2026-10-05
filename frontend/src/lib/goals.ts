import type { Goal } from '../api/types'
import { formatDuration } from './duration'

/** A goal in words, e.g. "best ≥ 100 catches" or "total ≥ 1h 00m 00s". */
export function goalSummary(goal: Pick<Goal, 'stat' | 'comparator' | 'target' | 'metric'>): string {
  const op = goal.comparator === 'gte' ? '≥' : '≤'
  if (goal.metric === 'duration') return `${goal.stat} ${op} ${formatDuration(goal.target)}`
  return `${goal.stat} ${op} ${goal.target} ${goal.metric}`
}

/** A goal with its trick, e.g. "753: best ≥ 100 catches". */
export function goalLabel(goal: Goal): string {
  const trick = goal.trick.name ?? goal.trick.siteswap ?? 'Trick'
  return `${trick}: ${goalSummary(goal)}`
}
