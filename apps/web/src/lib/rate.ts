import type { Metric, MetricStats, TrickRate } from '../api/types'
import { formatDuration } from './duration'

/**
 * Catches and a duration are two readings of one run, and a trick's rate
 * in catches per minute converts between them (#203, docs/adr/0003). The
 * server decides which rate applies; this is how it reads on screen.
 *
 * Two bounds keep the conversion honest, and both come from the server
 * with the rate: nothing under `minSeconds` converts at all (the first
 * seconds of a run go on getting the pattern going), and an estimated
 * catch count is only worth showing from `minEstimateSeconds` up.
 */

/** Whether there is a rate to convert with. */
export const hasRate = (
  rate: TrickRate | undefined,
): rate is TrickRate & { catchesPerMinute: number } =>
  rate != null && rate.catchesPerMinute != null && rate.catchesPerMinute > 0

/** How many catches a run of this length makes, or null below the floor. */
export function estimatedCatches(seconds: number, rate: TrickRate | undefined): number | null {
  if (!hasRate(rate) || seconds < rate.minSeconds) return null
  return Math.round((seconds * rate.catchesPerMinute) / 60)
}

/** How long a run of this many catches takes, or null below the floor. */
export function estimatedSeconds(catches: number, rate: TrickRate | undefined): number | null {
  if (!hasRate(rate)) return null
  const seconds = (catches * 60) / rate.catchesPerMinute
  return seconds < rate.minSeconds ? null : Math.round(seconds)
}

/**
 * The estimate to show beside a value, already in the other metric's
 * terms: "~ 320 catches" for a duration, "~ 2m 00s" for a catch count.
 * Null when there is nothing worth showing -- no rate, a run under the
 * floor, or a duration too short for a catch count to mean anything.
 */
export function estimateLabel(
  metric: Metric,
  value: number,
  rate: TrickRate | undefined,
): string | null {
  if (!hasRate(rate)) return null
  if (metric === 'duration') {
    if (value < rate.minEstimateSeconds) return null
    const catches = estimatedCatches(value, rate)
    return catches == null ? null : `~ ${catches} catches`
  }
  const seconds = estimatedSeconds(value, rate)
  return seconds == null ? null : `~ ${formatDuration(seconds)}`
}

/**
 * The better of a trick's two records, a catch count and a duration, once
 * the rate puts them on one scale: the longer run wins, whichever way it
 * was measured. Null when the two cannot be compared (no rate) and both
 * have to be shown; a single record needs no comparison.
 */
export function bestRun(
  stats: MetricStats[],
  rate: TrickRate | undefined,
): { metric: Metric; value: number } | null {
  const catches = stats.find((s) => s.metric === 'catches')?.best ?? null
  const duration = stats.find((s) => s.metric === 'duration')?.best ?? null
  if (catches == null && duration == null) return null
  if (duration == null) return { metric: 'catches', value: catches! }
  if (catches == null) return { metric: 'duration', value: duration }
  if (!hasRate(rate)) return null
  return (catches * 60) / rate.catchesPerMinute >= duration
    ? { metric: 'catches', value: catches }
    : { metric: 'duration', value: duration }
}

/** The rate itself, as a figure: "248 catches/min". */
export const formatRate = (catchesPerMinute: number): string =>
  `${Math.round(catchesPerMinute)} catches/min`

/** Where the rate in force comes from, in words. */
export function rateSourceLabel(rate: TrickRate): string {
  switch (rate.source) {
    case 'manual':
      return 'your own setting'
    case 'runs':
      return rate.runsMeasured === 1
        ? 'one run of yours timed and counted'
        : `${rate.runsMeasured} runs of yours timed and counted`
    case 'pattern':
      return 'the pattern'
    case 'none':
      return 'nothing to go on'
  }
}
