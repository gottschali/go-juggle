import type { JugglingRun, WatchedRuns } from '@gojuggle/video-tracker-react'
import type { Range } from './useReplay'

/** The whole seconds a run covers, as a clip's range takes them (a video is cut at whole seconds). */
export function runRange(run: JugglingRun, duration: number): Range {
  const start = Math.max(0, Math.floor(run.start))
  return [start, Math.min(Math.ceil(duration), Math.max(start + 1, Math.ceil(run.end)))]
}

/** How much before the last drop a new replay opens, seconds: what led to it. */
const BEFORE_END_SEC = 5
/** And how much after it, so that the ball is seen to fall. */
const AFTER_END_SEC = 1
/** A run that ended this long before the last attempt, seconds, may still be the drop to see. */
const SAME_DROP_SEC = 10
/** How long after the drop comes up on the delayed view Stop may be pressed, seconds. */
const REACT_SEC = 10

/**
 * The range a new replay opens on: the last drop. That is the end of the
 * last attempt, even one too short to be a run. What looks like one can also
 * be the walk to the screen, so it reaches back to the end of a run shortly
 * before. Undefined when nothing ended lately: then what the juggler wants
 * to see is something the search does not find.
 */
export function lastDrop(
  { runs, lastEnd }: Pick<WatchedRuns, 'runs' | 'lastEnd'>,
  duration: number,
  delay: number,
): Range | undefined {
  if (lastEnd === undefined || lastEnd < duration - delay - REACT_SEC) return undefined
  const run = runs.at(-1)
  const drop = run && run.end > lastEnd - SAME_DROP_SEC ? Math.min(run.end, lastEnd) : lastEnd
  return runRange({ start: drop - BEFORE_END_SEC, end: lastEnd + AFTER_END_SEC }, duration)
}

/** Whether the range is the run's. */
export const isRunRange = (run: JugglingRun, duration: number, range: Range): boolean => {
  const [start, end] = runRange(run, duration)
  return range[0] === start && range[1] === end
}
