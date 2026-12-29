import type { HandStyle } from '@gojuggle/animator-core'
import type { PropType } from '@gojuggle/animator-three'
import { playTone, type ToneOptions } from './beatAudio'
import { HAND_HZ } from './siteswapGame/metronome'

/** A throw as it is heard. */
export interface ThrowSound {
  hand: number
  height: number
  prop: PropType
  /** How often the prop turns over: a double sounds above a single. */
  turns?: number
  /** How the hand catches in between: it bends the tone. */
  pose?: HandStyle
  /** Thrown the reverse way: the tone is played backwards. */
  reversed?: boolean
}

export type Tone = ToneOptions & { frequency: number }

// What each prop is made of: tones at multiples of the hand's pitch.
const VOICES: Record<PropType, (ToneOptions & { ratio: number })[]> = {
  // a soft, round pop
  ball: [
    { ratio: 0.5, type: 'sine', durationMs: 150, gain: 0.26 },
    { ratio: 1, type: 'triangle', durationMs: 45, gain: 0.07 },
  ],
  // a block of wood: short, with the high partials of a bar
  club: [
    { ratio: 0.75, type: 'triangle', durationMs: 120, gain: 0.46 },
    { ratio: 2.07, type: 'square', durationMs: 45, gain: 0.085 },
    { ratio: 4.05, type: 'sine', durationMs: 30, gain: 0.075 },
  ],
  // a bell that rings on
  ring: [
    { ratio: 1, type: 'sine', durationMs: 480, gain: 0.12 },
    { ratio: 2.76, type: 'sine', durationMs: 300, gain: 0.06 },
    { ratio: 5.4, type: 'sine', durationMs: 140, gain: 0.03 },
  ],
  // the clink of china
  teapot: [
    { ratio: 2, type: 'triangle', durationMs: 130, gain: 0.12 },
    { ratio: 3.02, type: 'sine', durationMs: 90, gain: 0.07 },
  ],
}

// A claw snatches the tone down, a penguin lets it sag, an inverted hand turns it upward.
const GLIDES: Record<HandStyle, number> = { normal: 1, claw: 0.4, penguin: 0.75, inverted: 1.6 }

const PENTATONIC = [0, 2, 4, 7, 9]
/** The pitch so many steps up (or down) a scale in which any two notes go together. */
const steps = (n: number) => {
  const octave = Math.floor(n / PENTATONIC.length)
  return 2 ** (octave + PENTATONIC[n - octave * PENTATONIC.length] / 12)
}

/**
 * The tones a throw sounds with: the animator's metronome (handTick), a
 * voice per hand, in the sound of the prop, higher for a higher throw.
 */
export function tonesOf({ hand, height, prop, turns = 1, pose, reversed }: ThrowSound): Tone[] {
  const extra = prop === 'club' ? Math.max(0, turns - 1) : 0
  const pitch = HAND_HZ[hand % 2] * steps(Math.round(height - 3 + (turns - 1) + 2 * extra))
  return VOICES[prop].map(({ ratio, ...tone }) => ({
    ...tone,
    frequency: pitch * ratio,
    durationMs: tone.durationMs! / (1 + extra * 0.5),
    glide: GLIDES[pose ?? 'normal'],
    swell: reversed ?? false,
  }))
}

/** Plays the throws of a beat, each softer the more there are. */
export function playThrows(throws: ThrowSound[]): void {
  for (const t of throws)
    for (const { frequency, gain = 0, ...tone } of tonesOf(t))
      playTone(frequency, { ...tone, gain: gain / Math.sqrt(throws.length) })
}
