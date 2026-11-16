import type { Analysis } from '@gojuggle/video-tracker-core'

/** How the throws are timed when played back. */
export type RhythmMode = 'juggled' | 'even'

export interface RhythmTick {
  /** Milliseconds from the start of the playback. */
  atMs: number
  /** The throw's value; a tick for one that was not read. */
  value: number
}

/**
 * When to tick for each throw: at the times it was thrown ('juggled'), or on
 * an even beat of the pattern's own length, from the first throw seen
 * ('even'). Put side by side the two make the unevenness of the real
 * juggling audible. 'even' needs the throws' beats and the beat length, and
 * is empty without them.
 */
export function rhythmSchedule(
  throws: Analysis['throws'],
  beatSec: number | undefined,
  mode: RhythmMode,
): RhythmTick[] {
  if (throws.length === 0) return []
  const first = throws[0]
  if (mode === 'juggled') {
    return throws.map((thr) => ({
      atMs: Math.round((thr.t - first.t) * 1000),
      value: thr.value ?? 0,
    }))
  }
  if (beatSec === undefined || first.beat === undefined) return []
  const ticks: RhythmTick[] = []
  for (const thr of throws) {
    if (thr.beat === undefined) continue
    ticks.push({
      atMs: Math.round((thr.beat - first.beat) * beatSec * 1000),
      value: thr.value ?? 0,
    })
  }
  return ticks
}
