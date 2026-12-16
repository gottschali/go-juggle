// What a siteswap needs of the app that takes it: the kinds of notation it is
// written in. Plain async patterns (531) are understood everywhere, so only
// the other kinds are listed. Each app that takes a pattern lists the kinds
// it handles in the app registry (`AppMeta.pattern`), and the "Open in" menu
// and the pattern input both read it from there.

import type { SiteswapInfo } from '../api/types'
import i18next from 'i18next'

export type PatternFeature = 'sync' | 'multiplex' | 'passing' | 'polyrhythm'

/** Every feature, in the order the support matrix shows them. */
export const PATTERN_FEATURES: { id: PatternFeature; label: string; example: string }[] = [
  { id: 'sync', label: 'Sync', example: '(4,2x)' },
  { id: 'multiplex', label: 'Multiplex', example: '[43]14' },
  { id: 'passing', label: 'Passing', example: '<3p|3p>' },
  { id: 'polyrhythm', label: 'Polyrhythm', example: '({4,4,4},{6,6})' },
]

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
  const names = features.map(
    (feature) => PATTERN_FEATURES.find((f) => f.id === feature)?.label.toLowerCase() ?? feature,
  )
  if (names.length <= 1) return names.join('')
  return i18next.t('shared.namesAndVal', '{{names}} and {{val}}', {
    names: names.slice(0, -1).join(', '),
    val: names[names.length - 1],
  })
}
