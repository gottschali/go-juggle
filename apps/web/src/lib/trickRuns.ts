import type { Metric, PracticeLog } from '../api/types'
import { logValue, primaryMetric } from './progression'

/** Several logs of one trick, and what they add up to in the metric most of them are in. */
export interface TrickRuns {
  /** The trick and prop they share. */
  key: string
  logs: PracticeLog[]
  metric: Metric
  /** One per log, null for a log that says nothing in the metric. */
  values: (number | null)[]
  /** Null when all of them say nothing, or wait for the juggler to confirm them. */
  best: number | null
  mean: number
  total: number
}

/**
 * The logs of a session by trick, in the order the tricks were first done.
 * The same trick with another prop is another one, as its records are
 * (doc/adr/0014): `propOf` says what a log counts for.
 */
export function runsByTrick(
  logs: PracticeLog[],
  propOf: (log: PracticeLog) => string | null,
): TrickRuns[] {
  const groups = new Map<string, PracticeLog[]>()
  for (const log of logs) {
    const key = `${log.trickId} ${propOf(log) ?? ''}`
    groups.set(key, [...(groups.get(key) ?? []), log])
  }
  return [...groups].map(([key, group]) => summarize(key, group))
}

function summarize(key: string, logs: PracticeLog[]): TrickRuns {
  const metric = primaryMetric(logs)
  // A best the watch counted and nobody confirmed is a run like the others,
  // but not yet the best.
  const values = logs.map((log) => logValue({ ...log, bestUnconfirmed: false }, metric, undefined))
  const bests = logs.map((log) => logValue(log, metric, undefined)).filter((v) => v !== null)
  let total = 0
  let attempts = 0
  logs.forEach((log, i) => {
    const value = values[i]
    if (value === null) return
    total += log.metric === metric ? (log.sumValue ?? value) : value
    attempts += log.attempts
  })
  return {
    key,
    logs,
    metric,
    values,
    best: bests.length > 0 ? Math.max(...bests) : null,
    mean: attempts > 0 ? total / attempts : 0,
    total,
  }
}
