import {
  dwellBeatsToPct,
  DEFAULT_THROW_STYLE,
  HAND_STYLES,
  MULTIPLEX_STYLES,
  type HandStyle,
  type MultiplexStyle,
  type ThrowStyle,
  type ThrowStyles,
} from '@gojuggle/animator-core'
import type { PropType } from '@gojuggle/animator-three'
import { PRESETS } from '@gojuggle/animator-presets'
import type { TrickAnimation } from '../api/types'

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
  /** How every throw is made, unless `throwStyles` says otherwise: its multiplex layout, throw and catch. */
  style: ThrowStyle
  /** Per throw (animator-core's throwKey), what differs from `style`. */
  throwStyles: Record<string, Partial<ThrowStyle>>
}

export const ANIMATOR_DEFAULTS: AnimatorSettings = {
  preset: 'cascade',
  dwellPct: 60,
  tempo: 4,
  speed: 0.75,
  prop: 'ball',
  style: DEFAULT_THROW_STYLE,
  throwStyles: {},
}

/** The bounds of each numeric setting, as the controls offer them. */
export const ANIMATOR_RANGES = {
  dwellPct: { min: 0, max: 100 },
  tempo: { min: 2, max: 6 },
  speed: { min: 0.1, max: 2 },
} as const

// animator-three's PROP_TYPES, listed again so that reading a URL does not
// pull the three.js scene into the chunk of a page that only links to it.
const PROP_TYPES: readonly PropType[] = ['ball', 'ring', 'club', 'teapot']

const isPropType = (v: string | null): v is PropType =>
  v !== null && (PROP_TYPES as readonly string[]).includes(v)

const isMultiplexStyle = (v: unknown): v is MultiplexStyle =>
  (MULTIPLEX_STYLES as readonly unknown[]).includes(v)

const isHandStyle = (v: unknown): v is HandStyle => (HAND_STYLES as readonly unknown[]).includes(v)

/** The valid parts of a per-throw style: the rest is left out. */
const cleanStyle = (raw: { multiplex?: unknown; throw?: unknown; catch?: unknown }) => {
  const out: Partial<ThrowStyle> = {}
  if (isMultiplexStyle(raw.multiplex)) out.multiplex = raw.multiplex
  if (isHandStyle(raw.throw)) out.throw = raw.throw
  if (isHandStyle(raw.catch)) out.catch = raw.catch
  return out
}

/** Per-throw styles by throw key (like "2.1"), the invalid and empty ones left out. */
const cleanThrowStyles = (raw: Record<string, object | null | undefined>) => {
  const out: Record<string, Partial<ThrowStyle>> = {}
  for (const [key, style] of Object.entries(raw)) {
    if (!/^\d+\.\d+$/.test(key) || !style) continue
    const clean = cleanStyle(style)
    if (Object.keys(clean).length > 0) out[key] = clean
  }
  return out
}

/** The per-throw styles in a URL, a JSON object by throw: {"0.1":{"throw":"claw"}}. */
const readThrowStyles = (raw: string | null) => {
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null
    return parsed && typeof parsed === 'object'
      ? cleanThrowStyles(parsed as Record<string, object>)
      : {}
  } catch {
    return {}
  }
}

const writeThrowStyles = (styles: Record<string, Partial<ThrowStyle>>) =>
  Object.keys(styles).length > 0 ? JSON.stringify(styles) : ''

/** The settings as animator-core's buildSim takes them: per throw, only what differs from `style`. */
export const throwStylesOf = (s: AnimatorSettings): ThrowStyles => {
  const overrides: Record<string, Partial<ThrowStyle>> = {}
  for (const [key, over] of Object.entries(s.throwStyles)) {
    const differs = Object.fromEntries(
      Object.entries(over).filter(([k, v]) => v !== s.style[k as keyof ThrowStyle]),
    )
    if (Object.keys(differs).length > 0) overrides[key] = differs
  }
  return { ...s.style, overrides }
}

const paramNumber = (raw: string | null, range: { min: number; max: number }, fallback: number) => {
  const v = raw === null || raw === '' ? NaN : Number(raw)
  return Number.isFinite(v) ? Math.min(range.max, Math.max(range.min, v)) : fallback
}

/** The settings in a URL's query, each missing or invalid one at its default. */
export function readAnimatorSettings(params: URLSearchParams): AnimatorSettings {
  const preset = params.get('preset')
  const prop = params.get('prop')
  const multiplex = params.get('multiplex')
  const throwStyle = params.get('throw')
  const catchStyle = params.get('catch')
  const d = ANIMATOR_DEFAULTS
  return {
    preset: preset !== null && preset in PRESETS ? preset : d.preset,
    dwellPct: paramNumber(params.get('dwell'), ANIMATOR_RANGES.dwellPct, d.dwellPct),
    tempo: paramNumber(params.get('tempo'), ANIMATOR_RANGES.tempo, d.tempo),
    speed: paramNumber(params.get('speed'), ANIMATOR_RANGES.speed, d.speed),
    prop: isPropType(prop) ? prop : d.prop,
    style: {
      multiplex: isMultiplexStyle(multiplex) ? multiplex : d.style.multiplex,
      throw: isHandStyle(throwStyle) ? throwStyle : d.style.throw,
      catch: isHandStyle(catchStyle) ? catchStyle : d.style.catch,
    },
    throwStyles: readThrowStyles(params.get('throws')),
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
  sync('multiplex', s.style.multiplex, d.style.multiplex)
  sync('throw', s.style.throw, d.style.throw)
  sync('catch', s.style.catch, d.style.catch)
  sync('throws', writeThrowStyles(s.throwStyles), '')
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

/**
 * A trick's stored animation (#283) as the full settings: the defaults,
 * then its preset with the dwell and tempo that comes with, then whatever
 * else it sets. A preset the animator no longer has is left at the default.
 */
export function fromTrickAnimation(stored?: TrickAnimation | null): AnimatorSettings {
  const base =
    stored?.preset && stored.preset in PRESETS
      ? withPreset(ANIMATOR_DEFAULTS, stored.preset)
      : ANIMATOR_DEFAULTS
  return {
    ...base,
    dwellPct: stored?.dwellPct ?? base.dwellPct,
    tempo: stored?.tempo ?? base.tempo,
    speed: stored?.speed ?? base.speed,
    prop: stored?.prop ?? base.prop,
    style: {
      multiplex: stored?.multiplex ?? base.style.multiplex,
      throw: stored?.throwStyle ?? base.style.throw,
      catch: stored?.catchStyle ?? base.style.catch,
    },
    throwStyles: stored?.throws ? cleanThrowStyles(stored.throws) : base.throwStyles,
  }
}

/**
 * The settings as a trick stores them: only what differs from what the
 * preset brings, so a preset's own dwell and tempo stay its to change, and
 * null for the defaults.
 */
export function toTrickAnimation(s: AnimatorSettings): TrickAnimation | null {
  const base = fromTrickAnimation({ preset: s.preset })
  const out: TrickAnimation = {}
  if (s.preset !== ANIMATOR_DEFAULTS.preset) out.preset = s.preset
  if (Math.round(s.dwellPct) !== Math.round(base.dwellPct)) out.dwellPct = Math.round(s.dwellPct)
  if (Math.round(s.tempo * 10) !== Math.round(base.tempo * 10))
    out.tempo = Math.round(s.tempo * 10) / 10
  if (Math.round(s.speed * 100) !== Math.round(base.speed * 100))
    out.speed = Math.round(s.speed * 100) / 100
  if (s.prop !== base.prop) out.prop = s.prop
  if (s.style.multiplex !== base.style.multiplex) out.multiplex = s.style.multiplex
  if (s.style.throw !== base.style.throw) out.throwStyle = s.style.throw
  if (s.style.catch !== base.style.catch) out.catchStyle = s.style.catch
  const throws = throwStylesOf(s).overrides
  if (throws && Object.keys(throws).length > 0) out.throws = throws
  return Object.keys(out).length > 0 ? out : null
}
