import type { PatternAnimatorProps } from '@gojuggle/animator-react'
import type { Layers } from '@gojuggle/animator-three'
import { animatorPalette, animatorPropColors } from '../colors'
import {
  AVATAR_URL,
  fittingPreset,
  motionSettingsOf,
  type AnimatorSettings,
} from './animatorSettings'

// The juggler and the props, without the orbits' lines, as the full animator
// starts; layers and the camera are its to change.
const LAYERS: Layers = { props: true, hands: true, traces: false, body: true }

/**
 * The PatternAnimator a page embeds: a pattern juggled as the settings say,
 * whatever controls, camera and playback the page puts round it. Memoize it:
 * a new prop style is resolved again. With `orbitOrder` the orbits are colored
 * as in a rotation of the pattern drawn beside it (orbitsOfRotation).
 */
export function embeddedAnimator(pattern: string, s: AnimatorSettings, orbitOrder?: number[]) {
  const { choreo, ...motion } = motionSettingsOf(s)
  return {
    ...motion,
    preset: fittingPreset(s.preset, pattern),
    choreo: choreo ?? undefined,
    pattern,
    dwellPct: s.dwellPct,
    tempo: s.tempo,
    speed: s.speed,
    prop: {
      type: s.prop,
      spins: s.spin ? { [s.prop]: s.spin } : undefined,
      colors:
        orbitOrder?.map((orbit) => animatorPropColors[orbit % animatorPropColors.length]) ??
        animatorPropColors,
      overrides: {},
    },
    figureUrl: AVATAR_URL,
    layers: LAYERS,
    palette: animatorPalette,
    overlay: false,
  } satisfies Partial<PatternAnimatorProps>
}
