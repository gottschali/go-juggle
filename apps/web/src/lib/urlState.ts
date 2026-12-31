/**
 * The view state the address bar carries: every query parameter a page keeps
 * in the URL, in one registry, read and written through useUrlState. See
 * doc/adr/0009-url-view-state.md for the rules this module enforces.
 *
 * - The URL is the only copy: a page reads the value from here and sets it
 *   here, never into a useState of its own.
 * - Each parameter has a codec and a default; the default is left out of the
 *   URL, and a value that doesn't parse falls back to it.
 * - Changes replace the history entry; only a tab switch pushes one.
 * - Typed text reaches the URL once typing pauses (the browsers rate-limit
 *   history updates); the value itself updates at once.
 * - The same name means the same thing on every page: `pattern`, `q`,
 *   `regex`, `sort`, `page`, `size`, `tab`.
 *
 * nuqs is imported here only (lint enforces it), and this module is imported
 * by page-level files only (`src/pages`, `*Panel.tsx`, `*Page.tsx`): a
 * component used in more than one place, like TrickTable, takes its state as
 * props, so it does not write to the URL from inside a dialog.
 */
import {
  createParser,
  debounce,
  parseAsBoolean,
  parseAsJson,
  parseAsString,
  parseAsStringLiteral,
  useQueryState,
  useQueryStates,
  type Options,
  type SingleParserBuilder,
} from 'nuqs'
import { useMemo } from 'react'
import { LAYOUT_IDS, type LayoutId } from '../graph/layouts/types'
import { ANIMATOR_DEFAULTS, ANIMATOR_RANGES, PROP_TYPES } from './animatorDefaults'
import {
  DEFAULT_LIMIT,
  generatorFilterSpec,
  LIMIT_OPTIONS,
  parseGeneratorFilterSpec,
  defaultGeneratorFilters,
  type GeneratorFilters,
} from './generatorFilters'
import { isGraphAlgorithmId, type GraphAlgorithmId } from './graphAlgorithms'
import { goalOrderOptions, type GoalOrder } from './goals'
import { listOrderOptions, type ListOrder } from './listSort'
import { ALL_ROWS, DEFAULT_PAGE_SIZE, DEFAULT_TABLE_PAGE_SIZE } from './paging'
import {
  emptyPatternFilter,
  patternFilterFromJson,
  patternFilterToJson,
  type PatternFilter,
} from './patternFilter'
import { parsePassingInterface } from './passingInterface'
import { RHYTHMS } from './polyrhythm'
import { DEFAULT_SORTERS, parseSorters, serializeSorters, type SortCriterion } from './sortOrder'
import { MAX_DIFFICULTY, MIN_DIFFICULTY } from './trickFilter'
import { propKinds, type PropKind } from './props'

/** Text typed into a field: the URL follows once typing pauses. */
const TYPED: Options = { limitUrlUpdates: debounce(300) }
/** A tab is a place to go back to: switching one is a history entry of its own. */
const TAB: Options = { history: 'push' }

/** A whole number from 1 up: a page, a page size, a prop count. */
const parseAsWholeNumber = (min: number, max = Number.MAX_SAFE_INTEGER) =>
  createParser({
    parse: (v) => {
      const n = v.trim() === '' ? NaN : Number(v)
      return Number.isInteger(n) && n >= min && n <= max ? n : null
    },
    serialize: String,
  })
const parseAsCount = parseAsWholeNumber(1)

/** Rows per page: a count, or `all`. */
const parseAsPageSize = createParser({
  parse: (v) => (v === 'all' ? ALL_ROWS : parseAsCount.parse(v)),
  serialize: (n: number) => (n === ALL_ROWS ? 'all' : String(n)),
})

/** An inclusive range of whole numbers, `3-5`. */
const parseAsRange = createParser<[number, number]>({
  parse: (v) => {
    const m = /^(\d+)-(\d+)$/.exec(v)
    if (!m) return null
    const lo = Number(m[1])
    const hi = Number(m[2])
    return lo <= hi ? [lo, hi] : null
  },
  serialize: ([lo, hi]) => `${lo}-${hi}`,
  eq: (a, b) => a[0] === b[0] && a[1] === b[1],
})

/** Whole numbers, `3,5`; anything else in the list is dropped. */
const parseAsCounts = createParser<number[]>({
  parse: (v) =>
    v
      .split(',')
      .filter(Boolean)
      .map(Number)
      .filter((n) => Number.isInteger(n) && n >= 0),
  serialize: (v) => v.join(','),
  eq: (a, b) => a.join(',') === b.join(','),
})

/** Ids, `a,b`. */
const parseAsIds = createParser<string[]>({
  parse: (v) => v.split(',').filter(Boolean),
  serialize: (v) => v.join(','),
  eq: (a, b) => a.join(',') === b.join(','),
})

/** Prop kinds, `clubs,rings`, unknown ones dropped; `any` for none. */
const parseAsPropKinds = createParser<PropKind[]>({
  parse: (v) => v.split(',').filter((k): k is PropKind => propKinds.includes(k as PropKind)),
  serialize: (v) => (v.length > 0 ? v.join(',') : 'any'),
  eq: (a, b) => a.join(',') === b.join(','),
})

/** A table's sort: the column, `-` first for descending (`-lastPracticedAt`). */
export interface SortStatus {
  columnAccessor: string
  direction: 'asc' | 'desc'
}

const parseAsSort = createParser<SortStatus>({
  parse: (v) => {
    const desc = v.startsWith('-')
    const columnAccessor = desc ? v.slice(1) : v
    return /^[A-Za-z_]+$/.test(columnAccessor) && !Object.hasOwn(Object.prototype, columnAccessor)
      ? { columnAccessor, direction: desc ? 'desc' : 'asc' }
      : null
  },
  serialize: (s) => `${s.direction === 'desc' ? '-' : ''}${s.columnAccessor}`,
  eq: (a, b) => a.columnAccessor === b.columnAccessor && a.direction === b.direction,
})

/** A rhythm of polyrhythms, `3:2`, or none (''). */
const parseAsRhythm = createParser({
  parse: (v) => (v === '' || RHYTHMS.includes(v) ? v : null),
  serialize: (v: string) => v,
})

/** A four-handed passing interface (`pss`), or none (''). */
const parseAsPassingInterface = createParser({
  parse: (v) => (v === '' || parsePassingInterface(v) ? v.toLowerCase() : null),
  serialize: (v: string) => v,
})

/** The generator's yes/no criteria, the API's own spec (`prime=only,...`). */
type GeneratorModes = Pick<GeneratorFilters, 'prime' | 'excited' | 'orbit' | 'repeated' | 'sync'>
const parseAsGeneratorModes = createParser<GeneratorModes>({
  parse: (v) => parseGeneratorFilterSpec(v),
  serialize: (m) => generatorFilterSpec({ ...defaultGeneratorFilters, ...m }),
  eq: (a, b) =>
    generatorFilterSpec({ ...defaultGeneratorFilters, ...a }) ===
    generatorFilterSpec({ ...defaultGeneratorFilters, ...b }),
})

/** The generator's sort criteria, the API's own spec (`height=asc,excited=asc`). */
const parseAsSorters = createParser<SortCriterion[]>({
  parse: (v) => {
    const parsed = parseSorters(v)
    return parsed.length > 0 ? parsed : null
  },
  serialize: serializeSorters,
  eq: (a, b) => serializeSorters(a) === serializeSorters(b),
})

/** A trick table's pattern filters, as JSON of the fields that narrow. */
const parseAsPatternFilter = parseAsJson(patternFilterFromJson)
const patternFilterParser = createParser<PatternFilter>({
  parse: (v) => parseAsPatternFilter.parse(v),
  serialize: (f) => JSON.stringify(patternFilterToJson(f)),
  eq: (a, b) => JSON.stringify(patternFilterToJson(a)) === JSON.stringify(patternFilterToJson(b)),
})

/** The graph's sync choice: `1` or `0`, and null until one is made. */
const parseAsFlag = createParser({
  parse: (v) => (v === '1' ? true : v === '0' ? false : null),
  serialize: (v: boolean) => (v ? '1' : '0'),
})

const parseAsGraphAlgorithm = createParser<GraphAlgorithmId>({
  parse: (v) => (isGraphAlgorithmId(v) ? v : null),
  serialize: (v) => v,
})

/** A setting of the animator, clamped to its range and rounded to `decimals`. */
const parseAsSetting = (range: { min: number; max: number }, decimals: number) => {
  const round = (n: number) => Math.round(n * 10 ** decimals) / 10 ** decimals
  return createParser({
    parse: (v) => {
      const n = v === '' ? NaN : Number(v)
      return Number.isFinite(n) ? Math.min(range.max, Math.max(range.min, n)) : null
    },
    serialize: (n: number) => String(round(n)),
    eq: (a, b) => round(a) === round(b),
  })
}

/** On or off, `1` (or `true`) for on. */
const parseAsSwitch = createParser({
  parse: (v) => v === '1' || v === 'true',
  serialize: (v: boolean) => (v ? '1' : '0'),
})

interface UrlParam<T, D extends T | null> {
  /** The name in the address bar. */
  key: string
  parser: SingleParserBuilder<T>
  /** What a page shows without the parameter; never written to the URL. Null: the page tells. */
  default: D
}

const param = <T, D extends T | null = T>(
  key: string,
  parser: SingleParserBuilder<T>,
  defaultValue: D,
  options?: Options,
): UrlParam<T, D> => ({
  key,
  parser: options ? parser.withOptions(options) : parser,
  default: defaultValue,
})

export const PROFILE_TABS = [
  'overview',
  'logs',
  'tricks',
  'lists',
  'goals',
  'practice',
  'juggler',
  'settings',
] as const
export const MATRIX_MODES = ['pattern', 'permutation'] as const
export const PLZ_VIEWS = ['plz', 'siteswap'] as const
export const DISCOVER_SORTS = ['popular', 'recent'] as const

/**
 * Every parameter a page keeps in the URL. The shared names come first;
 * the rest are grouped by page. Two entries may share a key when they are
 * on different pages (`height` is the generator's range and the graph's
 * maximum); a page reading both would see the clash here.
 */
export const urlParams = {
  // Shared: the same name means the same thing everywhere.
  /** A siteswap, as the "Open in" menu passes it from app to app. */
  pattern: param('pattern', parseAsString, '', TYPED),
  /** A search box's text. */
  search: param('q', parseAsString, '', TYPED),
  /** The search is a regular expression. */
  regex: param('regex', parseAsBoolean, false),
  /** The page of a paginated list or table, from 1. */
  page: param('page', parseAsCount, 1),
  /**
   * The card (its trick's id) of the tricks shown as full-screen cards to
   * swipe through (TrickSwipeView, an experiment); absent while they are not.
   */
  swipeCard: param('swipe', parseAsString, null),
  /** Rows per page of a table. */
  pageSize: param('size', parseAsPageSize, DEFAULT_TABLE_PAGE_SIZE),
  /** A table's sort column and direction. */
  sort: param('sort', parseAsSort, { columnAccessor: 'name', direction: 'asc' } as SortStatus),

  // Siteswap Info
  infoGraph: param('graph', parseAsStringLiteral(['condensed', 'full'] as const), 'condensed'),
  /** A state picked from the States row, pointed out in the state graph. */
  infoState: param('state', parseAsString, ''),

  /** The list through which a trick was opened. */
  trickFromList: param('fromList', parseAsString, ''),
  /** The prop a trick done with anything is shown with: its list's. */
  trickShownProp: param('prop', parseAsStringLiteral(propKinds), null),
  // Trick library (TrickTable's filters, see TrickFilter)
  trickLibraryTab: param(
    'tab',
    parseAsStringLiteral(['library', 'community'] as const),
    'library',
    TAB,
  ),
  /** The Community tab's sort, on the key of the library's own: one tab shows at a time. */
  communitySort: param('sort', parseAsSort, {
    columnAccessor: 'popularity',
    direction: 'desc',
  } as SortStatus),
  trickProps: param('props', parseAsCounts, [] as number[]),
  /**
   * Prop kinds a trick is done with; a trick without a prop always matches.
   * Absent, the library takes the juggler's own props (their profile).
   */
  trickPropKinds: param('propKind', parseAsPropKinds, null as PropKind[] | null),
  /** Tags a trick must all carry; a tag's link (libraryHref) opens the library with one. */
  trickTags: param('tag', parseAsIds, [] as string[]),
  trickDifficulty: param('difficulty', parseAsRange, [MIN_DIFFICULTY, MAX_DIFFICULTY] as [
    number,
    number,
  ]),
  trickPatternFilter: param('filter', patternFilterParser, emptyPatternFilter),

  // Trick lists
  /** A list page's sort of its tricks; `position` is the list's own order. */
  listItemSort: param('sort', parseAsSort, {
    columnAccessor: 'position',
    direction: 'asc',
  } as SortStatus),
  listOrder: param(
    'order',
    parseAsStringLiteral(listOrderOptions.map((o) => o.value)),
    'progress' as ListOrder,
  ),
  /** The order of the profile's goals; not `order`, which is its lists'. */
  goalOrder: param(
    'goalOrder',
    parseAsStringLiteral(goalOrderOptions.map((o) => o.value)),
    'progress' as GoalOrder,
  ),
  /** A pathway list shown as its graph (`?view=graph`) rather than the list. */
  listPathView: param('view', parseAsStringLiteral(['graph'] as const), null),
  discoverSort: param('sort', parseAsStringLiteral(DISCOVER_SORTS), 'popular'),
  /** Other apps show results as an unsaved list (?view=temporary). */
  listsView: param('view', parseAsStringLiteral(['temporary'] as const), null),

  // Generator
  generatorProps: param('props', parseAsCount, 3),
  generatorHeight: param('height', parseAsRange, [0, 8] as [number, number]),
  generatorPeriod: param('period', parseAsRange, [1, 5] as [number, number]),
  generatorModes: param('filter', parseAsGeneratorModes, parseGeneratorFilterSpec(null)),
  /** Heights to exclude from the search. */
  generatorExclude: param('exclude', parseAsString, null),
  /** Heights every pattern must throw. */
  generatorMust: param('must', parseAsString, null),
  generatorMultiplex: param('multiplex', parseAsCount, 1),
  generatorLimit: param('limit', parseAsStringLiteral(LIMIT_OPTIONS), DEFAULT_LIMIT),
  /** Only the patterns compatible with this four-handed passing interface (`pss`). */
  generatorPassing: param('passing', parseAsPassingInterface, ''),
  generatorSorters: param('sorters', parseAsSorters, DEFAULT_SORTERS),
  /** Pick one matching pattern at random instead of listing them all. */
  generatorRandom: param('random', parseAsBoolean, false),
  generatorPageSize: param('size', parseAsPageSize, DEFAULT_PAGE_SIZE),
  /** Polyrhythms of a rhythm (`3:2`); none for vanilla and sync patterns. */
  rhythm: param('rhythm', parseAsRhythm, ''),

  // State graph explorer
  graphMode: param('mode', parseAsStringLiteral(['static', 'interactive'] as const), 'interactive'),
  graphLayout: param('layout', parseAsStringLiteral(LAYOUT_IDS), 'force' as LayoutId),
  graphProps: param('props', parseAsCount, 3),
  graphHeight: param('height', parseAsCount, 5),
  graphMultiplex: param('multiplex', parseAsCount, 1),
  /** Null until chosen: a sync pattern in the address then opens the sync graph. */
  graphSync: param('sync', parseAsFlag, null),
  /** Only the states near this one. */
  graphState: param('state', parseAsString, '', TYPED),
  graphDistance: param('distance', parseAsCount, 2),
  graphAlgorithm: param('algorithm', parseAsGraphAlgorithm, null),

  // Transformations
  // Older links' way to pick a tool; each now has its path, /apps/transform/slide.
  transformTool: param(
    'tool',
    parseAsStringLiteral(['retime', 'slide', 'sprung', 'prechac', 'rearrange'] as const),
    'rearrange',
  ),
  // PrechacThis's own name for it, so its links carry over (/apps/transform/prechac)
  prechacJugglers: param('persons', parseAsWholeNumber(2, 10), 2),
  /** The throw of a sprung pattern's extra prop. */
  sprungFiller: param('filler', parseAsWholeNumber(2, 24), 2),

  // Tabs and modes
  profileTab: param('tab', parseAsStringLiteral(PROFILE_TABS), 'overview', TAB),
  matrixMode: param('mode', parseAsStringLiteral(MATRIX_MODES), 'pattern'),
  matrixProps: param('props', parseAsWholeNumber(0, 35), 3),
  matrixPeriod: param('period', parseAsWholeNumber(1, 12), 5),

  // Blog
  /** The one tag the blog's index is narrowed to. */
  blogTag: param('tag', parseAsString, ''),

  // Pattern Animator (its links come from patternAnimatorHref)
  animatorPattern: param('ss', parseAsString, ''),
  animatorPreset: param('preset', parseAsString, ANIMATOR_DEFAULTS.preset),
  animatorDwell: param(
    'dwell',
    parseAsSetting(ANIMATOR_RANGES.dwellPct, 0),
    ANIMATOR_DEFAULTS.dwellPct,
  ),
  animatorTempo: param('tempo', parseAsSetting(ANIMATOR_RANGES.tempo, 1), ANIMATOR_DEFAULTS.tempo),
  animatorSpeed: param('speed', parseAsSetting(ANIMATOR_RANGES.speed, 2), ANIMATOR_DEFAULTS.speed),
  animatorProp: param('prop', parseAsStringLiteral(PROP_TYPES), ANIMATOR_DEFAULTS.prop),
  /** Debug overlays: axes and the carries' control polygons. */
  animatorDebug: param('debug', parseAsSwitch, false),
  /** Opened from a trick's page: its owner can save the settings back to it. */
  animatorTrick: param('trick', parseAsString, ''),
  /** The built-in trick currently open in the developer review. */
  animationReviewTrick: param('trick', parseAsString, ''),

  // Connecting a watch
  /** The code the watch shows. The name is the OAuth standard's (RFC 8628). */
  pairingCode: param('user_code', parseAsString, ''),

  // PLZ siteswaps
  plzView: param('view', parseAsStringLiteral(PLZ_VIEWS), 'plz'),
}

export type UrlParamName = keyof typeof urlParams
/** The value of a parameter, as a page sees it: null only where the default is. */
export type UrlValue<N extends UrlParamName> =
  (typeof urlParams)[N] extends UrlParam<infer T, infer D> ? (null extends D ? T | null : T) : never

/** Sets a parameter; null (or its default) takes it out of the URL. */
export type SetUrlValue<T> = (value: T | null | ((old: T) => T | null)) => Promise<URLSearchParams>

/**
 * A parameter of the address bar as state: its value (the default when the
 * URL leaves it out) and a setter. `defaultValue` overrides the registry's
 * default for a page that starts elsewhere (Siteswap Info opens on 531);
 * it is compared by its serialized form, so a literal array is fine.
 */
export function useUrlState<N extends UrlParamName>(
  name: N,
  defaultValue?: UrlValue<N>,
): [UrlValue<N>, SetUrlValue<UrlValue<N>>] {
  const entry = urlParams[name] as unknown as UrlParam<unknown, unknown>
  const fallback = defaultValue === undefined ? entry.default : defaultValue
  const fallbackKey = fallback === null ? null : entry.parser.serialize(fallback)
  const parser = useMemo(
    () => (fallback === null ? entry.parser : entry.parser.withDefault(fallback as object)),
    // The fallback is compared by its serialized form, not its identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entry, fallbackKey],
  )
  return useQueryState(entry.key, parser) as unknown as [UrlValue<N>, SetUrlValue<UrlValue<N>>]
}

/** The choreography settings are written together while the movement editor is open. */
const animatorChoreoParams = {
  mods: parseAsString.withDefault(''),
  choreo: parseAsString.withDefault(''),
  multiplex: parseAsString.withDefault(''),
  throw: parseAsString.withDefault(''),
  catch: parseAsString.withDefault(''),
  throws: parseAsString.withDefault(''),
  rules: parseAsString.withDefault(''),
  spin: parseAsString.withDefault(''),
}

export function useAnimatorChoreoUrl() {
  return useQueryStates(animatorChoreoParams)
}
