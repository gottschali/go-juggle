import {
  compileChoreo,
  docFromSettings,
  eventsFromChoreo,
  movementOfDoc,
  rulesFromEvents,
  type AnimationSpec,
  type ChoreoDoc,
  type EventChoreo,
  type Library,
  type Rule,
  type SimInput,
  type ThrowStyles,
} from '@gojuggle/animator-core'
import { lazyRecord } from './lazyRecord'
import { MODIFIERS, orderedModifiers } from './modifiers'
import { MOVES, POSITIONS } from './moves'
import { PRESETS } from './presets'

/**
 * The library entry a preset is, by its key. The hand-made reverse cascade
 * is `reversecascade`, since `reverse` is the modifier that reverses any
 * style.
 */
export const styleId = (preset: string) => (preset === 'reverse' ? 'reversecascade' : preset)

/**
 * The built-in library (doc/adr/0015-choreography-model.md): every preset as
 * a style, its slots rules per beat, the modifiers, the moves for chosen
 * throws, and the named positions.
 */
export const LIBRARY: Library = (() => {
  const lib: Record<string, () => Library[string]> = {}
  for (const key of Object.keys(PRESETS)) {
    lib[styleId(key)] = () => {
      const p = PRESETS[key]
      return {
        label: p.label,
        ...(p.note && { note: p.note }),
        rules: rulesFromEvents(eventsFromChoreo(p.fn, p.period)),
      }
    }
  }
  const add = (key: string, entry: Library[string]) => {
    if (key in lib) throw new Error(`library id used twice: ${key}`)
    lib[key] = () => entry
  }
  for (const [key, m] of Object.entries(MODIFIERS)) {
    add(key, { label: m.label, note: m.note, rules: m.rules })
  }
  for (const [key, m] of Object.entries(MOVES)) add(key, m)
  for (const [key, p] of Object.entries(POSITIONS)) add(key, { label: p.label, position: p.v })
  return lazyRecord(lib)
})()

/** How a pattern is to be animated, as the animator's settings say it today. */
export interface MotionSettings {
  /** A key of PRESETS: the style, unless the pattern has a movement of its own. */
  preset?: string
  /** The pattern's own movement, in place of the preset's. */
  choreo?: EventChoreo | null
  /** Keys of MODIFIERS, applied in MODIFIERS' order; an unknown one is skipped. */
  modifiers?: readonly string[]
  /** How the throws are made, for all and per throw. */
  styles?: ThrowStyles
  /** The trick's own rules, applied last: a move on chosen throws, an elbow over or under. */
  rules?: readonly Rule[]
}

/** The settings as a doc of rules over the built-in library, for a pattern of `fullPeriod` beats. */
export function docOf(s: MotionSettings, fullPeriod: number): ChoreoDoc {
  return docFromSettings(
    {
      style: s.preset && s.preset in PRESETS ? styleId(s.preset) : undefined,
      movement: s.choreo ?? undefined,
      modifiers: orderedModifiers(s.modifiers ?? []),
      styles: s.styles,
      rules: s.rules,
    },
    fullPeriod,
  )
}

/** What buildSim animates `input` with, from the settings. */
export const specFor = (input: SimInput, s: MotionSettings): AnimationSpec =>
  compileChoreo(docOf(s, input.fullPeriod), input, LIBRARY)

/**
 * The hands' movement the settings give, with the modifiers drawn into it,
 * slot by slot: what the choreography editor shows and moves. The styles
 * and the rules refine it on top, for a pattern, and are left out.
 */
export const movementOf = (s: Omit<MotionSettings, 'styles' | 'rules'>): EventChoreo =>
  movementOfDoc(docOf({ preset: s.preset, choreo: s.choreo, modifiers: s.modifiers }, 1), LIBRARY)
