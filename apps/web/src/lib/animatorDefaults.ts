import { DEFAULT_THROW_STYLE } from '@gojuggle/animator-core'
import type { PropType } from '@gojuggle/animator-three'
import type { AnimatorSettings } from './animatorSettings'

// The animator's defaults and bounds, apart from animatorSettings so the URL
// state registry (lib/urlState) can read them without the presets.

export const ANIMATOR_DEFAULTS: AnimatorSettings = {
  preset: 'cascade',
  modifiers: [],
  choreo: null,
  dwellPct: 60,
  tempo: 4,
  speed: 0.75,
  prop: 'ball',
  style: DEFAULT_THROW_STYLE,
  throwStyles: {},
  rules: [],
}

/** The bounds of each numeric setting, as the controls offer them. */
export const ANIMATOR_RANGES = {
  dwellPct: { min: 0, max: 100 },
  tempo: { min: 2, max: 6 },
  speed: { min: 0.1, max: 2 },
} as const

// animator-three's PROP_TYPES, listed again so that reading a URL does not
// pull the three.js scene into the chunk of a page that only links to it.
export const PROP_TYPES: readonly PropType[] = ['ball', 'ring', 'club', 'teapot']

export const isPropType = (v: string | null): v is PropType =>
  v !== null && (PROP_TYPES as readonly string[]).includes(v)
