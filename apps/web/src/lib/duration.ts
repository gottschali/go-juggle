import i18next from 'i18next'
/** Hours, minutes, and seconds of a duration given in seconds. */
export function splitDuration(totalSeconds: number): {
  hours: number
  minutes: number
  seconds: number
} {
  const total = Math.max(0, Math.round(totalSeconds))
  return {
    hours: Math.floor(total / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  }
}

/**
 * A duration in seconds as "1h 02m 05s", "2m 05s", or "45s": leading zero
 * units are dropped, later ones padded so a column of them lines up. Whole
 * minutes of an hour or more drop the seconds ("58h 21m").
 */
export function formatDuration(totalSeconds: number): string {
  const { hours, minutes, seconds } = splitDuration(totalSeconds)
  const pad = (n: number) => String(n).padStart(2, '0')
  if (hours > 0)
    return seconds > 0
      ? `${hours}h ${pad(minutes)}m ${pad(seconds)}s`
      : `${hours}h ${pad(minutes)}m`
  if (minutes > 0) return `${minutes}m ${pad(seconds)}s`
  return `${seconds}s`
}

/** A metric's value for display: durations as h/m/s, counts as numbers. */
export function formatMetricValue(metric: string, value: number, decimals = 0): string {
  if (metric === 'duration') return formatDuration(value)
  return decimals > 0 ? value.toFixed(decimals) : String(Math.round(value))
}

/** What a log recorded: "42 catches", "1m 05s", or a run measured both ways, "302 catches in 1m 40s". */
export function formatLogValue(log: {
  metric: string
  maxValue: number | null
  durationSeconds?: number | null
}): string {
  if (log.maxValue == null) return ''
  const value = `${formatMetricValue(log.metric, log.maxValue)}${log.metric === 'catches' ? ' catches' : ''}`
  return log.durationSeconds != null
    ? i18next.t('shared.valueInDurationSeconds', '{{value}} in {{durationSeconds}}', {
        value,
        durationSeconds: formatDuration(log.durationSeconds),
      })
    : value
}

/** A running time as a stopwatch shows it: "4:05", "1:02:05". */
export function formatClock(totalSeconds: number): string {
  const { hours, minutes, seconds } = splitDuration(totalSeconds)
  const pad = (n: number) => String(n).padStart(2, '0')
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`
}
