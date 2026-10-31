// The game's metronome: a tick on every beat, pitched by the throw like the
// Trainer's was, and a softer, lower one where the hand has nothing new to
// throw and just holds: a 0 (empty) or a 2 (held ball).

import { playChord } from '../beatAudio'
import { heightToFrequency } from '../siteswapBeats'

/** Beats where the hand throws nothing: nothing in it, or a ball held. */
export const isPauseBeat = (height: number): boolean => height === 0 || height === 2

const PAUSE_HZ = 130

export function tick(height: number): void {
  if (isPauseBeat(height)) {
    playChord([PAUSE_HZ], { type: 'sine', durationMs: 90, gain: 0.12 })
  } else {
    playChord([heightToFrequency(height)])
  }
}
