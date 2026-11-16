import type { Analysis } from '@gojuggle/video-tracker-core'

/**
 * The throws seen in a video, in a row of beats: the value of each throw on
 * its beat, and 0 on a beat with no throw seen. A beat with two throws keeps
 * the later one.
 */
export function beatValues(throws: Analysis['throws']): { first: number; values: number[] } {
  const byBeat = new Map<number, number>()
  for (const thr of throws) {
    if (thr.beat === undefined || thr.value === undefined) continue
    byBeat.set(thr.beat, Math.max(0, Math.round(thr.value)))
  }
  if (byBeat.size === 0) return { first: 0, values: [] }
  const beats = [...byBeat.keys()]
  const first = Math.min(...beats)
  const last = Math.max(...beats)
  return {
    first,
    values: Array.from({ length: last - first + 1 }, (_, k) => byBeat.get(first + k) ?? 0),
  }
}
