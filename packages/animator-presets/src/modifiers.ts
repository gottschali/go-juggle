import type { Rule } from '@gojuggle/animator-core'

// Modifiers: changes to a choreography that any style can take, and that
// stack. Each is a library entry of rules (doc/adr/0015-choreography-model.md):
// reverse, crossed and mirror are transforms of what the style before them
// produced; inverted, claw and penguin set how the hand is held. Reverse
// and inverted on the cascade make an inverted reverse cascade.

export interface Modifier {
  label: string
  /** What it does to the hands, for a menu's tooltip. */
  note: string
  rules: Rule[]
}

const transform = (kind: 'reverse' | 'crossed' | 'mirror'): Rule[] => [
  { select: {}, ops: [{ op: 'transform', kind }] },
]

export const MODIFIERS: Record<string, Modifier> = {
  reverse: {
    label: 'Reverse',
    note: 'Each hand throws from where it catches and catches where it throws: a cascade becomes a reverse cascade.',
    rules: transform('reverse'),
  },
  crossed: {
    label: 'Crossed arms',
    note: "Each hand works on the other's side, the arms crossed.",
    rules: transform('crossed'),
  },
  mirror: {
    label: 'Mirror',
    note: "The hands swap parts: the left does what the right did, on its own side. For a choreography that isn't the same for both hands.",
    rules: transform('mirror'),
  },
  inverted: {
    label: 'Inverted',
    note: 'Throws and catches at shoulder height, the hand turned in.',
    rules: [
      { select: {}, at: 'catch', ops: [{ op: 'pose', pose: 'inverted' }] },
      { select: {}, at: 'throw', ops: [{ op: 'pose', pose: 'inverted' }] },
    ],
  },
  claw: {
    label: 'Claw catches',
    note: 'Every catch comes down onto the prop from above, palm to the floor.',
    rules: [{ select: {}, at: 'catch', ops: [{ op: 'pose', pose: 'claw' }] }],
  },
  penguin: {
    label: 'Penguin catches',
    note: 'Every catch with the forearm turned, the hand open up.',
    rules: [{ select: {}, at: 'catch', ops: [{ op: 'pose', pose: 'penguin' }] }],
  },
}

/**
 * The modifiers among `modifiers` the library has, once each, in MODIFIERS'
 * order: the transforms first, then the poses, so a set of them means one
 * thing whatever order it was picked in.
 */
export const orderedModifiers = (modifiers: readonly string[]): string[] =>
  Object.keys(MODIFIERS).filter((key) => modifiers.includes(key))
