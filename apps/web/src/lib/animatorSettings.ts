import {
  dwellBeatsToPct,
  parseAnchor,
  readSpin,
  type Anchor,
  DEFAULT_THROW_STYLE,
  HAND_STYLES,
  MULTIPLEX_STYLES,
  timesFit,
  type ChoreoEvent,
  type EventChoreo,
  type HandStyle,
  type MultiplexStyle,
  type Rule,
  type Spin,
  type Vec3,
  type ThrowStyle,
  type ThrowStyles,
} from '@gojuggle/animator-core'
import type { PropType } from '@gojuggle/animator-three'
import {
  MODIFIERS,
  movementOf as movementOfSettings,
  PRESETS,
  type MotionSettings,
} from '@gojuggle/animator-presets'
import type { Trick, TrickAnimation } from '../api/types'
import { ANIMATOR_DEFAULTS, ANIMATOR_RANGES, isPropType } from './animatorDefaults'
import type { PropKind } from './props'

export { ANIMATOR_DEFAULTS, ANIMATOR_RANGES } from './animatorDefaults'

/** The rigged model the animators draw the juggler with, served from `public/`. */
export const AVATAR_URL = '/models/mannequin.glb'

/**
 * How a pattern is animated: the settings the Pattern Animator keeps in its
 * URL, which the info page's embedded animator links to it with. One shape
 * and one set of defaults for every place that animates a pattern (the
 * embed, the full animator, the card previews), so they move alike.
 */
export interface AnimatorSettings {
  /** Key into animator-presets' PRESETS: the hand movement. */
  preset: string
  /** Keys into animator-presets' MODIFIERS applied to it, in MODIFIERS' order. */
  modifiers: string[]
  /**
   * The pattern's own hand movement (a trick's), in place of the preset's,
   * the modifiers applied to it too; null for the preset's.
   */
  choreo: EventChoreo | null
  /** Dwell: the share of its time a hand holds a prop, in percent (dwellPctToBeats). */
  dwellPct: number
  /** Juggling pace, beats per second. */
  tempo: number
  /** Playback speed, independent of the pace. */
  speed: number
  prop: PropType
  /** How `prop` turns in the air (singles, flats, pancakes); null for its default (PROPS). */
  spin: Spin | null
  /** How every throw is made, unless `throwStyles` says otherwise: its multiplex layout, throw and catch. */
  style: ThrowStyle
  /** Per throw (animator-core's throwKey), what differs from `style`. */
  throwStyles: Record<string, Partial<ThrowStyle>>
  /**
   * The trick's own rules of the choreography model (doc/adr/0015), applied
   * after everything above: a move on chosen throws, an elbow over or under.
   */
  rules: Rule[]
}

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

/**
 * The settings as animator-core's buildSim takes them: per throw, only what
 * differs from `style`, and of `style` only what differs from the default,
 * so a preset's own poses (a chop, an inverted pass) show unless the trick
 * asks for another.
 */
export const throwStylesOf = (s: Pick<AnimatorSettings, 'style' | 'throwStyles'>): ThrowStyles => {
  const overrides: Record<string, Partial<ThrowStyle>> = {}
  for (const [key, over] of Object.entries(s.throwStyles)) {
    const differs = Object.fromEntries(
      Object.entries(over).filter(([k, v]) => v !== s.style[k as keyof ThrowStyle]),
    )
    if (Object.keys(differs).length > 0) overrides[key] = differs
  }
  const style = Object.fromEntries(
    Object.entries(s.style).filter(([k, v]) => v !== DEFAULT_THROW_STYLE[k as keyof ThrowStyle]),
  )
  return { ...style, overrides }
}

/**
 * What animator-presets' specFor animates the settings with: the hand
 * movement, its modifiers, how the throws are made and the trick's own
 * rules (a half shower's 7s thrown from outside). The 3D animator and the
 * card previews both animate from it, so a trick moves alike in each.
 */
export const motionSettingsOf = (
  s: Pick<AnimatorSettings, 'preset' | 'modifiers' | 'choreo' | 'style' | 'throwStyles' | 'rules'>,
): MotionSettings => ({
  preset: s.preset,
  choreo: s.choreo,
  modifiers: s.modifiers,
  styles: throwStylesOf(s),
  rules: s.rules,
})

/** The modifiers the animator has among `raw`, once each, in MODIFIERS' order. */
export const cleanModifiers = (raw: unknown): string[] =>
  Array.isArray(raw) ? Object.keys(MODIFIERS).filter((key) => raw.includes(key)) : []

const isPoint = (v: unknown): v is Vec3 =>
  Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x))

/** A slot read as a ChoreoEvent, or null where it is not one. */
const cleanSlot = (raw: unknown): ChoreoEvent | null => {
  if (!raw || typeof raw !== 'object') return null
  const s = raw as Record<string, unknown>
  const vias = (v: unknown) => (Array.isArray(v) && v.every(isPoint) ? v : null)
  const [carryVia, emptyVia] = [vias(s.carryVia), vias(s.emptyVia)]
  if (!isPoint(s.thr) || !isPoint(s.cat) || !carryVia || !emptyVia) return null
  const times = (v: unknown, n: number) =>
    Array.isArray(v) && v.every((t) => typeof t === 'number') && timesFit(v, n) ? v : undefined
  const [carryT, emptyT] = [times(s.carryT, carryVia.length), times(s.emptyT, emptyVia.length)]
  return {
    thr: s.thr,
    cat: s.cat,
    carryVia,
    emptyVia,
    ...(carryT && { carryT }),
    ...(emptyT && { emptyT }),
    ...(typeof s.dwell === 'number' && s.dwell > 0 && { dwell: s.dwell }),
    ...(isHandStyle(s.catchPose) && { catchPose: s.catchPose }),
    ...(isHandStyle(s.throwPose) && { throwPose: s.throwPose }),
  }
}

/**
 * A hand movement read as animator-core's EventChoreo: an even period and
 * for each hand period/2 slots of points. Anything else (a stored one gone
 * bad, a URL edited by hand) is null, the preset's movement.
 */
export function cleanChoreo(raw: unknown): EventChoreo | null {
  if (!raw || typeof raw !== 'object') return null
  const { period, events } = raw as { period?: unknown; events?: unknown }
  if (typeof period !== 'number' || period < 2 || period > 64 || period % 2 !== 0) return null
  if (!Array.isArray(events) || events.length !== 2) return null
  const hands = events.map((slots: unknown) =>
    Array.isArray(slots) && slots.length === period / 2 ? slots.map(cleanSlot) : null,
  )
  return hands.every((h): h is ChoreoEvent[] => !!h && h.every((s) => s !== null))
    ? { period, events: hands }
    : null
}

/**
 * A trick's rules read back: the ones shaped like rules (a selector, an
 * anchor animator-core reads, ops with a kind), the rest left out. The
 * compiler skips what it can't apply and says so in the spec's problems.
 */
export function cleanRules(raw: unknown): Rule[] {
  if (!Array.isArray(raw)) return []
  return raw.filter((r): r is Rule => {
    if (!r || typeof r !== 'object') return false
    const { select, at, ops, mods } = r as Record<string, unknown>
    return (
      !!select &&
      typeof select === 'object' &&
      (at === undefined || parseAnchor(at as Anchor) !== null) &&
      (ops === undefined ||
        (Array.isArray(ops) && ops.every((o) => o && typeof o === 'object' && 'op' in o))) &&
      (mods === undefined ||
        (Array.isArray(mods) &&
          mods.every((m) => m && typeof (m as { id?: unknown }).id === 'string')))
    )
  })
}

/** A trick's rules in a URL, as JSON. */
const readRules = (raw: string | null) => {
  try {
    return raw ? cleanRules(JSON.parse(raw)) : []
  } catch {
    return []
  }
}

/** The prop's spin in a URL, as JSON. */
const readSpinParam = (raw: string | null) => {
  try {
    return raw ? readSpin(JSON.parse(raw)) : null
  } catch {
    return null
  }
}

/** A hand movement in a URL, as JSON. */
const readChoreo = (raw: string | null) => {
  try {
    return raw ? cleanChoreo(JSON.parse(raw)) : null
  } catch {
    return null
  }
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
    modifiers: cleanModifiers(params.get('mods')?.split(',')),
    choreo: readChoreo(params.get('choreo')),
    dwellPct: paramNumber(params.get('dwell'), ANIMATOR_RANGES.dwellPct, d.dwellPct),
    tempo: paramNumber(params.get('tempo'), ANIMATOR_RANGES.tempo, d.tempo),
    speed: paramNumber(params.get('speed'), ANIMATOR_RANGES.speed, d.speed),
    prop: isPropType(prop) ? prop : d.prop,
    spin: readSpinParam(params.get('spin')),
    style: {
      multiplex: isMultiplexStyle(multiplex) ? multiplex : d.style.multiplex,
      throw: isHandStyle(throwStyle) ? throwStyle : d.style.throw,
      catch: isHandStyle(catchStyle) ? catchStyle : d.style.catch,
    },
    throwStyles: readThrowStyles(params.get('throws')),
    rules: readRules(params.get('rules')),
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
  sync('mods', cleanModifiers(s.modifiers).join(','), '')
  sync('choreo', s.choreo ? JSON.stringify(s.choreo) : '', '')
  sync('dwell', String(Math.round(s.dwellPct)), String(d.dwellPct))
  sync('tempo', String(Math.round(s.tempo * 10) / 10), String(d.tempo))
  sync('speed', String(Math.round(s.speed * 100) / 100), String(d.speed))
  sync('prop', s.prop, d.prop)
  sync('spin', s.spin ? JSON.stringify(s.spin) : '', '')
  sync('multiplex', s.style.multiplex, d.style.multiplex)
  sync('throw', s.style.throw, d.style.throw)
  sync('catch', s.style.catch, d.style.catch)
  sync('throws', writeThrowStyles(s.throwStyles), '')
  sync('rules', s.rules.length > 0 ? JSON.stringify(s.rules) : '', '')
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

/** Splits a sync pair's inside at its comma, not one inside a multiplex: "2x,[25,3]". */
const splitPair = (inside: string): [string, string] | null => {
  let depth = 0
  for (let i = 0; i < inside.length; i++) {
    if (inside[i] === '[') depth++
    else if (inside[i] === ']') depth--
    else if (inside[i] === ',' && depth === 0) return [inside.slice(0, i), inside.slice(i + 1)]
  }
  return null
}

/** The notation's beats: a sync pattern's pairs, an async one's throws; null for anything else. */
const beatsOf = (s: string): string[] | null => {
  const beats = s.startsWith('(') ? s.match(/\([^()]*\)/g) : s.match(/\[[^\]]*\]|[0-9a-z]T?/g)
  return beats && beats.join('') === s ? beats : null
}

/**
 * A pattern's notation, so that the ways of writing the same pattern read
 * the same: without spaces, a sync pattern's asterisk written out as its
 * mirrored half ((4,2x)* is (4,2x)(2x,4)), and started on the beat that
 * writes it first in order ((4,2x)(2x,4) is (2x,4)(4,2x)). Anything it
 * cannot take apart (passing, long heights, a polyrhythm) is left as it is.
 */
export function notationKey(pattern: string): string {
  let s = pattern.replace(/\s+/g, '')
  if (s.endsWith('*')) {
    const pairs = beatsOf(s.slice(0, -1))
    const mirrored = pairs?.map((p) => {
      const halves = splitPair(p.slice(1, -1))
      return halves ? `(${halves[1]},${halves[0]})` : null
    })
    if (!pairs || !mirrored?.every((m) => m !== null)) return s
    s = pairs.join('') + mirrored.join('')
  }
  const beats = beatsOf(s)
  if (!beats) return s
  const rotations = beats.map((_, i) => [...beats.slice(i), ...beats.slice(0, i)].join(''))
  return rotations.reduce((a, b) => (b < a ? b : a))
}

/** Reverse and crossed arms have toggles, and Reverse Mills Mess has a dedicated shortcut. */
export function choreographyChoices() {
  const styles: { value: string; label: string }[] = []
  const examples: typeof styles = []
  for (const [value, preset] of Object.entries(PRESETS)) {
    if (['reverse', 'crossedarms', 'reversemills'].includes(value)) continue
    const group = preset.auto?.pattern || value === 'statue' ? examples : styles
    group.push({ value, label: preset.label })
  }
  examples.sort((a, b) => a.label.localeCompare(b.label))
  return { styles, examples }
}

/**
 * The presets that fit `pattern`: every general one, and one written for a
 * single pattern (the factory's 42, Burke's barrage) on that pattern however
 * it is written.
 */
export function presetsFor(pattern: string): { value: string; label: string }[] {
  return Object.entries(PRESETS)
    .filter(([value]) => fittingPreset(value, pattern) === value)
    .map(([value, p]) => ({ value, label: p.label }))
}

/** `preset` where it fits `pattern` (presetsFor), else the default rather than animate it badly. */
export function fittingPreset(preset: string, pattern: string): string {
  if (!(preset in PRESETS)) return ANIMATOR_DEFAULTS.preset
  const own = PRESETS[preset].auto?.pattern
  return !own || notationKey(own) === notationKey(pattern) ? preset : ANIMATOR_DEFAULTS.preset
}

/**
 * The hands' movement the settings animate, as a document to edit: the
 * pattern's own or the preset's, with the modifiers drawn into it.
 */
export function movementOf(
  s: Pick<AnimatorSettings, 'preset' | 'modifiers' | 'choreo'>,
): EventChoreo {
  return movementOfSettings({
    preset: s.preset in PRESETS ? s.preset : ANIMATOR_DEFAULTS.preset,
    choreo: s.choreo,
    modifiers: s.modifiers,
  })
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
 * The prop a trick is animated with: its saved animation's, else its own
 * prop's where the animator draws it; undefined for balls.
 */
export const trickAnimatorProp = (
  stored?: TrickAnimation | null,
  trickProp?: PropKind | null,
): PropType | undefined => stored?.prop ?? (trickProp ? ANIMATOR_PROPS[trickProp] : undefined)

/** The prop kind the animator's prop is; undefined for balls, its default. */
export const animatorPropKind = (type?: PropType): PropKind | undefined =>
  type === 'club' ? 'clubs' : type === 'ring' ? 'rings' : undefined

/**
 * A trick as it is shown on a list for a prop: one done with anything
 * (doc/adr/0014) is juggled with the list's, one that names its own keeps it.
 */
export const shownWith = (trick: Trick, prop?: PropKind | null): Trick =>
  prop && !trick.prop && !trick.animation?.prop ? { ...trick, prop } : trick

/**
 * A trick's stored animation as the full settings: the defaults,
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
    modifiers: cleanModifiers(stored?.modifiers),
    choreo: cleanChoreo(stored?.choreo),
    dwellPct: stored?.dwellPct ?? base.dwellPct,
    tempo: stored?.tempo ?? base.tempo,
    speed: stored?.speed ?? base.speed,
    prop: stored?.prop ?? base.prop,
    spin: readSpin(stored?.spin),
    style: {
      multiplex: stored?.multiplex ?? base.style.multiplex,
      throw: stored?.throwStyle ?? base.style.throw,
      catch: stored?.catchStyle ?? base.style.catch,
    },
    throwStyles: stored?.throws ? cleanThrowStyles(stored.throws) : base.throwStyles,
    rules: cleanRules(stored?.rules),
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
  const spin = readSpin(s.spin)
  // the wire leaves 'auto' turns out, as readSpin does
  if (spin) out.spin = spin as NonNullable<TrickAnimation['spin']>
  if (s.style.multiplex !== base.style.multiplex) out.multiplex = s.style.multiplex
  if (s.style.throw !== base.style.throw) out.throwStyle = s.style.throw
  if (s.style.catch !== base.style.catch) out.catchStyle = s.style.catch
  const throws = throwStylesOf(s).overrides
  if (throws && Object.keys(throws).length > 0) out.throws = throws
  const modifiers = cleanModifiers(s.modifiers)
  if (modifiers.length > 0) out.modifiers = modifiers
  if (s.choreo) out.choreo = s.choreo
  // the wire's rules are the same JSON, its ops one shape with optional fields
  if (s.rules.length > 0) out.rules = s.rules as NonNullable<TrickAnimation['rules']>
  return Object.keys(out).length > 0 ? out : null
}
