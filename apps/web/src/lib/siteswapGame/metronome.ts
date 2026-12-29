// The game's metronome: a tick on every beat, pitched by the throw like the
// Trainer's was, and a softer, lower one where the hand has nothing new to
// throw and just holds: a 0 (empty) or a 2 (held ball). The animator's
// metronome, handTick, ticks in a voice per hand instead.

import { playChord } from '../beatAudio'

/**
 * Maps a throw height to a metronome pitch (Hz): higher throws sound higher,
 * each height a distinct pitch. Height 0 (a rest) is silent.
 */
export function heightToFrequency(height: number): number {
  if (height <= 0) {
    return 0
  }
  // Chromatic steps anchored so a "3" sounds at A3 (220 Hz).
  return 220 * Math.pow(2, (height - 3) / 12)
}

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

// The animator's two voices, a fifth apart: the first hand's (a
// polyrhythm's faster) higher, the second's lower.
export const HAND_HZ = [880, 587]

/**
 * The animator's metronome: a tick for the hands that throw on a beat, in
 * each hand's voice, so the two rhythms of a polyrhythm are heard apart.
 * Where both throw at once the two voices sound together, louder: the
 * accent that marks where the rhythms meet. A 0 is no throw.
 */
export function handTick(throws: { hand: number; height: number }[]): void {
  const hands = new Set(throws.filter((t) => t.height > 0).map((t) => t.hand % 2))
  const voices = [...hands].map((hand) => HAND_HZ[hand])
  if (voices.length === 0) return
  playChord(voices, { type: 'square', durationMs: 45, gain: voices.length > 1 ? 0.14 : 0.08 })
}
