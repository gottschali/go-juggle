import type { JugglingRun } from '@gojuggle/video-tracker-react'
import type { Range } from './useReplay'

/** The whole seconds a run covers, as a clip's range takes them (a video is cut at whole seconds). */
export function runRange(run: JugglingRun, duration: number): Range {
  const start = Math.max(0, Math.floor(run.start))
  return [start, Math.min(Math.ceil(duration), Math.max(start + 1, Math.ceil(run.end)))]
}

/** Whether the range is the run's. */
export const isRunRange = (run: JugglingRun, duration: number, range: Range): boolean => {
  const [start, end] = runRange(run, duration)
  return range[0] === start && range[1] === end
}
