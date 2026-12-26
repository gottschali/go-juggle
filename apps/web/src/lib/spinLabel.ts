import { PROP_SPINS, type Spin } from '@gojuggle/animator-core'
import type { PropType } from '@gojuggle/animator-three'
import i18next from 'i18next'
import { lowercaseFirst } from './translationText'

// The spins' names, by the name a prop type gives them (PROP_SPINS).
const SPIN_LABELS = {
  basic: 'animator.harness.spinBasic',
  dip: 'animator.harness.spinDip',
  flat: 'animator.harness.spinFlat',
  flatFront: 'animator.harness.spinFlatFront',
  helicopter: 'animator.harness.spinHelicopter',
  normal: 'animator.harness.spinNormal',
  outsidePancake: 'animator.harness.spinOutsidePancake',
  overhead: 'animator.harness.spinOverhead',
  pancake: 'animator.harness.spinPancake',
  tumble: 'animator.harness.spinTumble',
} as const

// What jugglers call a club's normal throw, by its turns.
const TURNS_LABELS: Partial<Record<number, 'singles' | 'doubles' | 'triples' | 'quads'>> = {
  1: 'singles',
  2: 'doubles',
  3: 'triples',
  4: 'quads',
}

/** Whether two spins point and turn alike, whichever way round and however often. */
export const sameSpin = (a: Spin, b: Spin) => a.orient === b.orient && a.axis === b.axis

/** A number of turns, halves as a fraction: 1½. */
export const turnsText = (n: number) => (n % 1 ? `${Math.floor(n) || ''}½` : String(n))

/** A named spin's name, by its key in PROP_SPINS. */
export const spinName = (id: string): string =>
  id in SPIN_LABELS ? i18next.t(SPIN_LABELS[id as keyof typeof SPIN_LABELS]) : id

/** The key of a spin among its prop's named ones, or undefined for a custom one. */
export const spinId = (type: PropType, spin: Spin): string | undefined => {
  const named: Record<string, Spin> = type === 'ball' ? {} : PROP_SPINS[type]
  return Object.keys(named).find((id) => sameSpin(named[id], spin))
}

/** How a prop is thrown, in a few words: "Doubles", "Reverse singles", "Flat", "Pancake, 2 spins". */
export function spinLabel(type: PropType, spin: Spin): string {
  const id = spinId(type, spin)
  const turns = spin.axis && typeof spin.turns === 'number' ? spin.turns : null
  const spins =
    turns === null ? null : i18next.t('animator.spin.turnsSpins', { turns: turnsText(turns) })
  let label = id ? spinName(id) : i18next.t('animator.harness.spinCustom')
  if (id === 'normal' && turns !== null) {
    const known = TURNS_LABELS[turns]
    label = known ? i18next.t(`animator.spin.${known}`) : spins!
  } else if (spins) label = `${label}, ${spins}`
  return spin.reverse ? i18next.t('animator.spin.reverse', { spin: lowercaseFirst(label) }) : label
}
