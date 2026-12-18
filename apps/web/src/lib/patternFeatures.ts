// What a siteswap needs of the app that takes it: the kinds of notation it is
// written in. Plain async patterns (531) are understood everywhere, so only
// the other kinds are listed. Each app that takes a pattern lists the kinds
// it handles in the app registry (`AppMeta.pattern`), and the "Open in" menu
// and the pattern input both read it from there.

import type { SiteswapInfo } from '../api/types'
import i18next from 'i18next'

export type PatternFeature = 'sync' | 'multiplex' | 'passing' | 'polyrhythm' | 'prechac'

/** Every feature, in the order the support matrix shows them. */
export const PATTERN_FEATURES: {
  id: PatternFeature
  label: string
  example: string
  /** A name, which keeps its capital in a sentence. */
  properNoun?: boolean
}[] = [
  { id: 'sync', label: 'Sync', example: '(4,2x)' },
  { id: 'multiplex', label: 'Multiplex', example: '[43]14' },
  { id: 'passing', label: 'Passing', example: '<3p|3p>' },
  { id: 'polyrhythm', label: 'Polyrhythm', example: '({4,4,4},{6,6})' },
  { id: 'prechac', label: 'Prechac', example: '4.5p 3 3', properNoun: true },
]

/** Plain async notation, which every app takes: first in the support matrix, always checked. */
export const PLAIN_ASYNC = { label: 'Async', example: '531' }

/** Every feature's id, for a site that takes them all. */
export const ALL_FEATURES: PatternFeature[] = PATTERN_FEATURES.map(({ id }) => id)

/** The kinds of notation a pattern is written in. */
export function featuresOf(info: Pick<SiteswapInfo, 'flags'>): PatternFeature[] {
  const flags = info.flags
  if (!flags) return []
  return PATTERN_FEATURES.filter(({ id }) => {
    switch (id) {
      case 'sync':
        return flags.Sync
      case 'multiplex':
        return flags.Multiplex
      case 'passing':
        return flags.Passing
      case 'polyrhythm':
        return flags.Polyrhythm
      case 'prechac':
        return flags.Prechac
    }
  }).map(({ id }) => id)
}

/** The features a pattern needs that an app does not handle. */
export function unsupportedFeatures(
  needed: readonly PatternFeature[],
  supported: readonly PatternFeature[],
): PatternFeature[] {
  return needed.filter((feature) => !supported.includes(feature))
}

/** "sync and multiplex": the labels of features, lowercase, joined for a sentence. */
export function describeFeatures(features: readonly PatternFeature[]): string {
  const names = features.map((feature) => {
    const f = PATTERN_FEATURES.find((candidate) => candidate.id === feature)
    if (!f) return feature
    return f.properNoun ? f.label : f.label.toLowerCase()
  })
  if (names.length <= 1) return names.join('')
  return i18next.t('siteswap.namesVal', {
    names: names.slice(0, -1).join(', '),
    val: names[names.length - 1],
  })
}
