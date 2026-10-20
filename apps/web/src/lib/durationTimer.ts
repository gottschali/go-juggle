/** How the practice timer turns a stopwatch reading into a logged duration. */
export interface DurationTimerSettings {
  /** Seconds taken off every run: the time between pressing start and juggling, and between the drop and pressing stop. */
  subtractSeconds: number
  /** Runs shorter than this (after subtracting) don't count, e.g. a false start. */
  minimumSeconds: number
  /** Tick audibly every this many counted seconds. */
  tickEverySeconds: number
  ticks: boolean
}

export const defaultDurationTimerSettings: DurationTimerSettings = {
  subtractSeconds: 0,
  minimumSeconds: 0,
  tickEverySeconds: 60,
  ticks: false,
}

/** The counted time of a run that has lasted elapsedMs, in (fractional) seconds, never below zero. */
export function countedSeconds(
  elapsedMs: number,
  settings: Pick<DurationTimerSettings, 'subtractSeconds'>,
): number {
  return Math.max(0, elapsedMs / 1000 - settings.subtractSeconds)
}

/** Whether a run's counted time is long enough to log. */
export function meetsMinimum(
  counted: number,
  settings: Pick<DurationTimerSettings, 'minimumSeconds'>,
): boolean {
  return counted >= settings.minimumSeconds && counted >= 1
}

/** The whole seconds to log for a stopped run, or null when it doesn't count. */
export function loggedSeconds(elapsedMs: number, settings: DurationTimerSettings): number | null {
  const counted = countedSeconds(elapsedMs, settings)
  if (!meetsMinimum(counted, settings)) return null
  return Math.floor(counted)
}

/** Whether the counted time crossed a tick boundary between two readings. */
export function crossedTick(
  previous: number,
  current: number,
  settings: DurationTimerSettings,
): boolean {
  if (!settings.ticks || settings.tickEverySeconds <= 0) return false
  return (
    Math.floor(current / settings.tickEverySeconds) >
    Math.floor(previous / settings.tickEverySeconds)
  )
}
