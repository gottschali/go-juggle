import { dwellBeatsToPct } from '@gojuggle/animator-core'
import type { PropType } from '@gojuggle/animator-three'
import { PRESETS } from '@gojuggle/animator-presets'
import type { TrickAnimation } from '../api/types'
import { ANIMATOR_DEFAULTS, ANIMATOR_RANGES, isPropType } from './animatorDefaults'
import type { PropKind } from './props'

export { ANIMATOR_DEFAULTS, ANIMATOR_RANGES } from './animatorDefaults'

/**
 * How a pattern is animated: the settings the Pattern Animator keeps in its
 * URL, which the info page's embedded animator links to it with. One shape
 * and one set of defaults for every place that animates a pattern (the
 * embed, the full animator, the card previews), so they move alike.
 */
export interface AnimatorSettings {
  /** Key into animator-presets' PRESETS: the hand movement. */
  preset: string
  /** Dwell, 0-100% of the range animator-core supports (dwellPctToBeats). */
  dwellPct: number
  /** Juggling pace, beats per second. */
  tempo: number
  /** Playback speed, independent of the pace. */
  speed: number
  prop: PropType
}

const paramNumber = (raw: string | null, range: { min: number; max: number }, fallback: number) => {
  const v = raw === null || raw === '' ? NaN : Number(raw)
  return Number.isFinite(v) ? Math.min(range.max, Math.max(range.min, v)) : fallback
}

/** The settings in a URL's query, each missing or invalid one at its default. */
export function readAnimatorSettings(params: URLSearchParams): AnimatorSettings {
  const preset = params.get('preset')
  const prop = params.get('prop')
  const d = ANIMATOR_DEFAULTS
  return {
    preset: preset !== null && preset in PRESETS ? preset : d.preset,
    dwellPct: paramNumber(params.get('dwell'), ANIMATOR_RANGES.dwellPct, d.dwellPct),
    tempo: paramNumber(params.get('tempo'), ANIMATOR_RANGES.tempo, d.tempo),
    speed: paramNumber(params.get('speed'), ANIMATOR_RANGES.speed, d.speed),
    prop: isPropType(prop) ? prop : d.prop,
  }
}

/**
 * Writes the settings into `params`, leaving out the ones at their default
 * so a plain link stays short. Slider steps leave float residue, so the
 * numbers are rounded first.
 */
export function writeAnimatorSettings(params: URLSearchParams, s: AnimatorSettings) {
  const d = ANIMATOR_DEFAULTS
  const sync = (key: string, value: string, def: string) => {
    if (value === def) params.delete(key)
    else params.set(key, value)
  }
  sync('preset', s.preset, d.preset)
  sync('dwell', String(Math.round(s.dwellPct)), String(d.dwellPct))
  sync('tempo', String(Math.round(s.tempo * 10) / 10), String(d.tempo))
  sync('speed', String(Math.round(s.speed * 100) / 100), String(d.speed))
  sync('prop', s.prop, d.prop)
}

/**
 * The Pattern Animator's route, opened on `pattern` with these settings,
 * and for a trick, `trick`'s id: its owner can save the settings back to it.
 */
export function patternAnimatorHref(pattern: string, s: AnimatorSettings, trick?: string): string {
  const params = new URLSearchParams({ ss: pattern })
  writeAnimatorSettings(params, s)
  if (trick) params.set('trick', trick)
  return `/apps/pattern-animator?${params.toString()}`
}

/**
 * The presets that fit `pattern`: every general one, and one written for a
 * single pattern (the factory's 42, Burke's barrage) only on that pattern.
 */
export function presetsFor(pattern: string): { value: string; label: string }[] {
  return Object.entries(PRESETS)
    .filter(([, p]) => !p.auto?.pattern || p.auto.pattern === pattern)
    .map(([value, p]) => ({ value, label: p.label }))
}

/** The settings with another preset, and the dwell and tempo it comes with, if any. */
export function withPreset(s: AnimatorSettings, preset: string): AnimatorSettings {
  const auto = PRESETS[preset]?.auto
  return {
    ...s,
    preset,
    dwellPct: auto?.dwell !== undefined ? dwellBeatsToPct(auto.dwell) : s.dwellPct,
    tempo: auto?.tempo ?? s.tempo,
  }
}

/** The animator's prop for a trick's prop kind; undefined for one it can't draw. */
const ANIMATOR_PROPS: Partial<Record<PropKind, PropType>> = {
  balls: 'ball',
  clubs: 'club',
  rings: 'ring',
}

/**
 * A trick's stored animation (#283) as the full settings: the defaults,
 * then its preset with the dwell and tempo that comes with, then whatever
 * else it sets. A preset the animator no longer has is left at the default.
 * The trick's own prop (doc/adr/0014), when the animator can draw it, is
 * the prop unless the stored animation names another.
 */
export function fromTrickAnimation(
  stored?: TrickAnimation | null,
  trickProp?: PropKind | null,
): AnimatorSettings {
  const preset =
    stored?.preset && stored.preset in PRESETS
      ? withPreset(ANIMATOR_DEFAULTS, stored.preset)
      : ANIMATOR_DEFAULTS
  const base = { ...preset, prop: (trickProp && ANIMATOR_PROPS[trickProp]) || preset.prop }
  return {
    ...base,
    dwellPct: stored?.dwellPct ?? base.dwellPct,
    tempo: stored?.tempo ?? base.tempo,
    speed: stored?.speed ?? base.speed,
    prop: stored?.prop ?? base.prop,
  }
}

/**
 * The settings as a trick stores them: only what differs from what the
 * preset brings, so a preset's own dwell and tempo stay its to change, and
 * null for the defaults.
 */
export function toTrickAnimation(
  s: AnimatorSettings,
  trickProp?: PropKind | null,
): TrickAnimation | null {
  const base = fromTrickAnimation({ preset: s.preset }, trickProp)
  const out: TrickAnimation = {}
  if (s.preset !== ANIMATOR_DEFAULTS.preset) out.preset = s.preset
  if (Math.round(s.dwellPct) !== Math.round(base.dwellPct)) out.dwellPct = Math.round(s.dwellPct)
  if (Math.round(s.tempo * 10) !== Math.round(base.tempo * 10))
    out.tempo = Math.round(s.tempo * 10) / 10
  if (Math.round(s.speed * 100) !== Math.round(base.speed * 100))
    out.speed = Math.round(s.speed * 100) / 100
  if (s.prop !== base.prop) out.prop = s.prop
  return Object.keys(out).length > 0 ? out : null
}
