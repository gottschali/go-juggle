import type { Goal } from '../api/types'

/** A goal in words, e.g. "best ≥ 100 catches". */
export function goalSummary(goal: Pick<Goal, 'stat' | 'comparator' | 'target' | 'metric'>): string {
  return `${goal.stat} ${goal.comparator === 'gte' ? '≥' : '≤'} ${goal.target} ${goal.metric}`
}
