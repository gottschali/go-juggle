// How loud the room is between the catches.
//
// A catch is a click a few hundredths of a second long; music, a fan, traffic
// or a crowd is there all the time. So the quietest moment of the last few
// seconds is the room, whether or not somebody is juggling in it, and when
// that is loud the catches no longer stand out and the detector misses runs
// or cuts them short.

import { FRAME_SEC } from './features.ts'

/** The floor is the quietest frame of this many seconds, give or take a block. */
const WINDOW_SEC = 3
const BLOCKS = 6
const BLOCK_FRAMES = Math.round(WINDOW_SEC / BLOCKS / FRAME_SEC)
/** At or below this a frame is digital silence, which says nothing about the room. */
const SILENCE_DB = -95

/**
 * The room's noise floor at or above which the detector stops being
 * dependable, dB re full scale over the mel bands. Measured by mixing noise
 * into the recordings in data/: they sit at -47 or below as recorded, and
 * with hiss mixed in the first runs are lost or cut short at about -39. It
 * is a rough line, since a microphone's gain moves both numbers.
 */
export const NOISY_DB = -40

/** Tracks the noise floor from the level of each frame (FeatureExtractor.levelDb). */
export class NoiseMeter {
  /** The quietest frame of each of the last BLOCKS blocks; the last one is still filling. */
  private readonly minima: number[] = [Infinity]
  private inBlock = 0

  push(levelDb: number): void {
    if (levelDb <= SILENCE_DB) return
    const last = this.minima.length - 1
    this.minima[last] = Math.min(this.minima[last], levelDb)
    this.inBlock += 1
    if (this.inBlock === BLOCK_FRAMES) {
      this.inBlock = 0
      this.minima.push(Infinity)
      if (this.minima.length > BLOCKS) this.minima.shift()
    }
  }

  /** The noise floor in dB re full scale, or null before a full block has been heard. */
  get floorDb(): number | null {
    if (this.minima.length < 2) return null
    return Math.min(...this.minima)
  }
}
