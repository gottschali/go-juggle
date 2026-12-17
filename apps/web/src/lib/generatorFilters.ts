import { heightStatesToParams, type HeightState } from './heightStates'
import { formatPassingInterface } from './passingInterface'
import type { FilterMode } from './patternFilter'
import { throwToChar } from './siteswapNotation'
import i18next from 'i18next'

/**
 * The generator's options beyond props, period and height range: what its
 * filter dialog holds. They narrow or cap a search rather than set it up.
 */
export interface GeneratorFilters {
  heights: Record<number, HeightState>
  prime: FilterMode
  excited: FilterMode
  orbit: FilterMode
  repeated: FilterMode
  /** Sync patterns, (4x,2x), which come from a search of their own. */
  sync: FilterMode
  multiplex: number | string
  /** A LIMIT_OPTIONS value; '0' is no limit. */
  limit: string
  /**
   * Only the patterns compatible with this four-handed passing interface,
   * `pss` (lib/passingInterface); '' for any. It fixes the period.
   */
  passing: string
  /** A polyrhythm such as 3:2, or an empty string for an even rhythm. */
  rhythm: string
}

/**
 * How many patterns a run collects before it gives up. The search space grows
 * fast enough that a few clicks on the period slider can ask for millions of
 * patterns; the default caps that at a number a browser can still show, and
 * the result says so when it bites.
 */
export const LIMIT_OPTIONS = ['1000', '10000', '100000', '0']
export const DEFAULT_LIMIT = '10000'

export const formatLimit = (limit: string) =>
  limit === '0'
    ? i18next.t('generator.filters.noLimit')
    : Number(limit).toLocaleString('en-US').replace(/,/g, ' ')

/**
 * What the generator starts with: prime vanilla patterns without repeats.
 */
export const defaultGeneratorFilters: GeneratorFilters = {
  heights: {},
  prime: 'only',
  excited: 'include',
  orbit: 'include',
  repeated: 'exclude',
  sync: 'exclude',
  multiplex: 1,
  limit: DEFAULT_LIMIT,
  passing: '',
  rhythm: '',
}

/** The filter spec the API takes, `prime=only,excited=include,...`. */
export const generatorFilterSpec = (f: GeneratorFilters) =>
  `prime=${f.prime},excited=${f.excited},single_orbit=${f.orbit},repeated=${f.repeated},sync=${f.sync}`

/** Reads a filter spec back; a criterion it leaves out keeps its default. */
export function parseGeneratorFilterSpec(
  spec: string | null,
): Pick<GeneratorFilters, 'prime' | 'excited' | 'orbit' | 'repeated' | 'sync'> {
  const modes: Partial<Record<string, FilterMode>> = {}
  for (const pair of (spec ?? '').split(',')) {
    const [key, val] = pair.split('=')
    if (key && (val === 'include' || val === 'exclude' || val === 'only')) modes[key] = val
  }
  const d = defaultGeneratorFilters
  return {
    prime: modes.prime ?? d.prime,
    excited: modes.excited ?? d.excited,
    orbit: modes.single_orbit ?? d.orbit,
    repeated: modes.repeated ?? d.repeated,
    sync: modes.sync ?? d.sync,
  }
}

const sameHeights = (a: Record<number, HeightState>, b: Record<number, HeightState>) => {
  const pa = heightStatesToParams(a)
  const pb = heightStatesToParams(b)
  return pa.excludeHeights === pb.excludeHeights && pa.mustHeights === pb.mustHeights
}

/** How many options differ from the defaults, for the dialog's button. */
export function generatorFilterCount(f: GeneratorFilters): number {
  const d = defaultGeneratorFilters
  return [
    !sameHeights(f.heights, d.heights),
    f.prime !== d.prime,
    f.excited !== d.excited,
    f.orbit !== d.orbit,
    f.repeated !== d.repeated,
    f.sync !== d.sync,
    Number(f.multiplex) !== Number(d.multiplex),
    f.limit !== d.limit,
    f.passing !== d.passing,
    f.rhythm !== d.rhythm,
  ].filter(Boolean).length
}

const MODE_SUMMARIES = {
  prime: () => [
    i18next.t('generator.filters.primeOnly'),
    i18next.t('generator.filters.compositeOnly'),
  ],
  excited: () => [
    i18next.t('generator.filters.excitedOnly'),
    i18next.t('generator.filters.groundOnly'),
  ],
  orbit: () => [
    i18next.t('generator.filters.singleOrbitOnly'),
    i18next.t('generator.filters.noSingleOrbit'),
  ],
  repeated: () => [
    i18next.t('generator.filters.repeatsOnly'),
    i18next.t('generator.filters.noRepeats'),
  ],
  sync: () => [i18next.t('generator.filters.syncOnly'), i18next.t('generator.filters.noSync')],
}

/**
 * What the options narrow the search to, in short phrases ("Prime only",
 * "Without 0, 2"), so the defaults show too while the dialog is closed.
 */
export function generatorFilterSummary(f: GeneratorFilters): string[] {
  const parts: string[] = []
  for (const key of ['prime', 'excited', 'orbit', 'repeated', 'sync'] as const) {
    const [only, exclude] = MODE_SUMMARIES[key]()
    if (f[key] === 'only') parts.push(only)
    if (f[key] === 'exclude') parts.push(exclude)
  }
  const { excludeHeights, mustHeights } = heightStatesToParams(f.heights)
  const throws = (list: string) => list.split(',').map(Number).map(throwToChar).join(', ')
  if (excludeHeights)
    parts.push(
      i18next.t('generator.filters.withoutThrows', {
        throws: throws(excludeHeights),
      }),
    )
  if (mustHeights)
    parts.push(i18next.t('generator.filters.throws', { throws: throws(mustHeights) }))
  if (Number(f.multiplex) > 1)
    parts.push(
      i18next.t('generator.filters.multiplex', {
        multiplex: f.multiplex,
      }),
    )
  if (f.limit !== DEFAULT_LIMIT)
    parts.push(i18next.t('generator.filters.limit', { limit: formatLimit(f.limit) }))
  if (f.rhythm) parts.push(i18next.t('generator.filters.rhythm', { rhythm: f.rhythm }))
  if (f.passing)
    parts.push(
      i18next.t('common.passingInterfaceValue', {
        passing: formatPassingInterface(f.passing),
      }),
    )
  return parts
}
