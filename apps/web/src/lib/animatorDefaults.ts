import { DEFAULT_THROW_STYLE, DWELL_PCT } from '@gojuggle/animator-core'
import type { PropType } from '@gojuggle/animator-three'
import type { AnimatorSettings } from './animatorSettings'

// The animator's defaults and bounds, apart from animatorSettings so the URL
// state registry (lib/urlState) can read them without the presets.

export const ANIMATOR_DEFAULTS: AnimatorSettings = {
  preset: 'cascade',
  modifiers: [],
  choreo: null,
  // 1.3 beats, Juggling Lab's default
  dwellPct: 65,
  tempo: 4,
  speed: 0.5,
  prop: 'ball',
  spin: null,
  style: DEFAULT_THROW_STYLE,
  throwStyles: {},
  rules: [],
}

/** The bounds of each numeric setting, as the controls offer them. */
export const ANIMATOR_RANGES = {
  dwellPct: DWELL_PCT,
  tempo: { min: 2, max: 6 },
  // a power of two either side of the default, the slider's middle
  speed: { min: 0.125, max: 2 },
} as const

// animator-three's PROP_TYPES, listed again so that reading a URL does not
// pull the three.js scene into the chunk of a page that only links to it.
export const PROP_TYPES: readonly PropType[] = ['ball', 'ring', 'club', 'teapot']

export const isPropType = (v: string | null): v is PropType =>
  v !== null && (PROP_TYPES as readonly string[]).includes(v)
