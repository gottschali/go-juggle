import type { JugglingRun } from '@gojuggle/video-tracker-react'
import type { Range } from './useReplay'

/** The whole seconds a run covers, as a clip's range takes them (a video is cut at whole seconds). */
export function runRange(run: JugglingRun, duration: number): Range {
  const start = Math.max(0, Math.floor(run.start))
  return [start, Math.min(Math.ceil(duration), Math.max(start + 1, Math.ceil(run.end)))]
}

/** How much of the last run a new replay opens on, seconds: the drop, and what led to it. */
const BEFORE_END_SEC = 5
/** And how much after it, so that the ball is seen to fall. */
const AFTER_END_SEC = 1

/** The range a new replay opens on: the end of its last run. Undefined without one. */
export function lastRunEnd(runs: JugglingRun[], duration: number): Range | undefined {
  const last = runs.at(-1)
  if (!last) return undefined
  const start = Math.max(last.start, last.end - BEFORE_END_SEC)
  return runRange({ start, end: last.end + AFTER_END_SEC }, duration)
}

/** Whether the range is the run's. */
export const isRunRange = (run: JugglingRun, duration: number, range: Range): boolean => {
  const [start, end] = runRange(run, duration)
  return range[0] === start && range[1] === end
}
