import type { Metric, MetricStats, TrickRate } from '../api/types'
import { formatDuration } from './duration'
import i18next from 'i18next'

/**
 * Catches and a duration are two readings of one run, and a trick's rate
 * in catches per minute converts between them (#203, doc/adr/0003). The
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
    return catches == null
      ? null
      : i18next.t('shared.catches', '~ {{catches}} catches', { catches })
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

/**
 * What a trick falls back to without a hand-set rate: the user's own
 * timed runs if they have any, else the pattern's. Null when there is
 * neither.
 */
export function defaultRate(rate: TrickRate): { perMinute: number; from: string } | null {
  if (rate.runs != null) {
    return {
      perMinute: rate.runs,
      from: i18next.t('shared.yourCountTimedRuns', {
        defaultValue_one: 'your timed run',
        defaultValue_other: 'your {{count}} timed runs',
        count: rate.runsMeasured,
      }),
    }
  }
  if (rate.pattern != null)
    return { perMinute: rate.pattern, from: i18next.t('shared.thePattern', 'the pattern') }
  return null
}

/**
 * A warning for a hand-set rate that is probably a typo: under half or
 * over double what the default says (#203). Juggling tempo varies, but
 * not by that much for one trick. Null when it looks plausible, or when
 * there is nothing to compare it with.
 */
export function rateWarning(perMinute: number, rate: TrickRate): string | null {
  const fallback = defaultRate(rate)
  if (fallback == null || perMinute <= 0) return null
  const ratio = perMinute / fallback.perMinute
  if (ratio >= 0.5 && ratio <= 2) return null
  return i18next.t(
    'shared.valThanThePerMinuteOfFromIsThatRight',
    '{{val}} than the {{perMinute}} of {{from}}: is that right?',
    {
      val:
        ratio < 1
          ? i18next.t('shared.farSlower', 'Far slower')
          : i18next.t('shared.farFaster', 'Far faster'),
      perMinute: formatRate(fallback.perMinute),
      from: fallback.from,
    },
  )
}

/** A rate per minute as catches per second: 170.4 reads "2.84/s". */
export const formatPerSecondRate = (catchesPerMinute: number): string =>
  `${(catchesPerMinute / 60).toFixed(2)}/s`

/** The rate itself, as a figure: "248 catches/min". */
export const formatRate = (catchesPerMinute: number): string =>
  `${Math.round(catchesPerMinute)} catches/min`

/** Where the rate in force comes from, in words. */
export function rateSourceLabel(rate: TrickRate): string {
  switch (rate.source) {
    case 'manual':
      return i18next.t('shared.yourOwnSetting', 'your own setting')
    case 'runs':
      return i18next.t('shared.countRunsOfYoursTimedAndCounted', {
        defaultValue_one: 'one run of yours timed and counted',
        defaultValue_other: '{{count}} runs of yours timed and counted',
        count: rate.runsMeasured,
      })
    case 'pattern':
      return i18next.t('shared.thePattern', 'the pattern')
    case 'none':
      return i18next.t('shared.nothingToGoOn', 'nothing to go on')
  }
}
