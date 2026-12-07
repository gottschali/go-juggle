import type { TrickPattern } from '../api/types'
import {
  HEIGHT_EXCLUDE,
  HEIGHT_INCLUDE,
  HEIGHT_MUST,
  heightsForState,
  type HeightState,
} from './heightStates'

/**
 * How a yes/no fact of a pattern narrows a list, the generator's filter
 * modes: 'include' doesn't filter, 'exclude' drops the patterns that have
 * it, 'only' keeps just those.
 */
export type FilterMode = 'include' | 'exclude' | 'only'

export const matchesFilterMode = (value: boolean, mode: FilterMode) =>
  mode === 'include' || (mode === 'only') === value

/** A comparison of a pattern's number with a value. */
export type CompareOp = '<' | '<=' | '=' | '!=' | '>=' | '>'

export const COMPARE_OPS: { value: CompareOp; label: string }[] = [
  { value: '<', label: '<' },
  { value: '<=', label: '≤' },
  { value: '=', label: '=' },
  { value: '!=', label: '≠' },
  { value: '>=', label: '≥' },
  { value: '>', label: '>' },
]

export function compare(a: number, op: CompareOp, b: number): boolean {
  switch (op) {
    case '<':
      return a < b
    case '<=':
      return a <= b
    case '=':
      return a === b
    case '!=':
      return a !== b
    case '>=':
      return a >= b
    case '>':
      return a > b
  }
}

interface FieldBase<K extends string> {
  key: K
  label: string
  /** Shown beside the field where it's picked, for the less obvious ones. */
  description?: string
}

/** A yes/no fact of a pattern. */
export interface FlagField<K extends string = string> extends FieldBase<K> {
  kind: 'flag'
  get: (p: TrickPattern) => boolean
}

/** A number a pattern has. */
export interface NumberField<K extends string = string> extends FieldBase<K> {
  kind: 'number'
  get: (p: TrickPattern) => number
  /** Whole numbers only (a count); otherwise a measure with decimals. */
  integer: boolean
}

export type PatternField = FlagField | NumberField

/**
 * Every fact of a pattern a filter can ask about: one entry per field of
 * the server's TrickPattern worth filtering by. The dialog's dedicated
 * controls cover the common ones; a custom condition can pick any of them,
 * so a new fact needs only an entry here.
 */
export const PATTERN_FIELDS = [
  { kind: 'flag', key: 'async', label: 'Async', get: (p) => !p.isSync },
  { kind: 'flag', key: 'sync', label: 'Sync', get: (p) => p.isSync },
  { kind: 'flag', key: 'multiplex', label: 'Multiplex', get: (p) => p.isMultiplex },
  { kind: 'flag', key: 'passing', label: 'Passing', get: (p) => p.isPassing },
  {
    kind: 'flag',
    key: 'prime',
    label: 'Prime',
    description: 'Never visits the same state twice in a period',
    get: (p) => p.isPrime,
  },
  {
    kind: 'flag',
    key: 'excited',
    label: 'Excited',
    description: 'Never passes through the ground state',
    get: (p) => p.isExcited,
  },
  {
    kind: 'flag',
    key: 'scramblable',
    label: 'Scramblable',
    description: 'Every order of its throws is a siteswap too',
    get: (p) => p.isScramblable,
  },
  { kind: 'number', key: 'period', label: 'Period', integer: true, get: (p) => p.period },
  { kind: 'number', key: 'props', label: 'Props', integer: true, get: (p) => p.props },
  {
    kind: 'number',
    key: 'maxHeight',
    label: 'Highest throw',
    integer: true,
    get: (p) => p.maxHeight,
  },
  {
    kind: 'number',
    key: 'multiplexSize',
    label: 'Multiplex size',
    description: 'Most props one hand throws at once; 1 without multiplex',
    integer: true,
    get: (p) => p.multiplex,
  },
  { kind: 'number', key: 'jugglers', label: 'Jugglers', integer: true, get: (p) => p.jugglers },
  {
    kind: 'number',
    key: 'orbits',
    label: 'Orbits',
    description: 'How many cycles the throws fall into (531: the 5 and 1, and the 3)',
    integer: true,
    get: (p) => p.orbits.length,
  },
  {
    kind: 'number',
    key: 'primeParts',
    label: 'Prime parts',
    description: 'How many prime patterns a composite one is made of; 0 for a prime one',
    integer: true,
    get: (p) => p.composition.length,
  },
  {
    kind: 'number',
    key: 'heuristicDifficulty',
    label: 'Computed difficulty',
    description: "The siteswap library's estimate, not the trick's published difficulty",
    integer: false,
    get: (p) => p.difficulty,
  },
  {
    kind: 'number',
    key: 'catchesPerMinute',
    label: 'Catches per minute',
    integer: false,
    get: (p) => p.catchesPerMinute,
  },
] as const satisfies readonly PatternField[]

export type PatternFieldKey = (typeof PATTERN_FIELDS)[number]['key']
export type FlagFieldKey = Extract<(typeof PATTERN_FIELDS)[number], { kind: 'flag' }>['key']

const fieldsByKey = new Map<string, PatternField>(PATTERN_FIELDS.map((f) => [f.key, f]))
export const patternField = (key: PatternFieldKey): PatternField => fieldsByKey.get(key)!

/** The kinds of siteswap, filtered side by side. */
export const KIND_FIELDS: FlagFieldKey[] = ['async', 'sync', 'multiplex', 'passing']
/** The structural facts the generator also filters by. */
export const PROPERTY_FIELDS: FlagFieldKey[] = ['prime', 'excited']

/**
 * The period range a filter can ask for. The top of it doesn't filter, so a
 * pattern with more throws than MAX_PERIOD still shows unless the upper
 * bound is pulled down.
 */
export const MIN_PERIOD = 1
export const MAX_PERIOD = 12

/**
 * The throw heights a height range can ask for, the generator's bounds.
 * Like the period range its top doesn't filter: a pattern throwing higher
 * still shows unless the upper bound is pulled down.
 */
export const MIN_RANGE_HEIGHT = 0
export const MAX_RANGE_HEIGHT = 20

export type Parity = 'any' | 'even' | 'odd'

/** A period as a range, or as the specific periods to keep; either even/odd only. */
export interface PeriodFilter {
  mode: 'range' | 'values'
  range: [number, number]
  /** The periods to keep in 'values' mode; none doesn't filter. */
  values: number[]
  parity: Parity
}

/** A field compared with a value: the dialog's custom conditions. */
export interface PatternCondition {
  field: PatternFieldKey
  op: CompareOp
  /** A number for a number field; 1 (yes) or 0 (no) for a flag. */
  value: number
}

/** What a list of patterns is narrowed by, beyond the notation. Empty fields don't filter. */
export interface PatternFilter {
  /** Per yes/no field: the kinds and the structural facts. */
  modes: Partial<Record<FlagFieldKey, FilterMode>>
  period: PeriodFilter
  /** Every throw between these heights, inclusive, the generator's height range; the top is open. */
  heightRange: [number, number]
  /** Most props thrown at once, compared with a value; null doesn't filter. */
  multiplex: { op: CompareOp; value: number } | null
  /** Throw heights the pattern must leave out (exclude) or use (must). */
  heights: Record<number, HeightState>
  custom: PatternCondition[]
}

export const emptyPeriodFilter: PeriodFilter = {
  mode: 'range',
  range: [MIN_PERIOD, MAX_PERIOD],
  values: [],
  parity: 'any',
}

export const emptyPatternFilter: PatternFilter = {
  modes: {},
  period: emptyPeriodFilter,
  heightRange: [MIN_RANGE_HEIGHT, MAX_RANGE_HEIGHT],
  multiplex: null,
  heights: {},
  custom: [],
}

const periodNarrows = ({ mode, range: [lo, hi], values, parity }: PeriodFilter) =>
  parity !== 'any' || (mode === 'range' ? lo > MIN_PERIOD || hi < MAX_PERIOD : values.length > 0)

export const heightRangeNarrows = ([lo, hi]: [number, number]) =>
  lo > MIN_RANGE_HEIGHT || hi < MAX_RANGE_HEIGHT

const heightsNarrow = (heights: Record<number, HeightState>) =>
  Object.values(heights).some((state) => state !== HEIGHT_INCLUDE)

/**
 * How many filters are narrowing, for the badge on the button that opens
 * them: each yes/no field set, the period, the height range, the multiplex
 * size, the height chips (once, however many are set), and each custom
 * condition.
 */
export const patternFilterCount = (f: PatternFilter) =>
  Object.values(f.modes).filter((m) => m !== 'include').length +
  (periodNarrows(f.period) ? 1 : 0) +
  (heightRangeNarrows(f.heightRange) ? 1 : 0) +
  (f.multiplex ? 1 : 0) +
  (heightsNarrow(f.heights) ? 1 : 0) +
  f.custom.length

function matchesPeriod(period: number, { mode, range: [lo, hi], values, parity }: PeriodFilter) {
  if (parity === 'even' && period % 2 !== 0) return false
  if (parity === 'odd' && period % 2 === 0) return false
  if (mode === 'values') return values.length === 0 || values.includes(period)
  // At MAX_PERIOD the upper bound is open: longer patterns stay.
  return period >= lo && (hi >= MAX_PERIOD || period <= hi)
}

/**
 * A predicate for the patterns filter keeps. A trick without a siteswap has
 * no pattern, and drops out as soon as any pattern filter is on, the way an
 * unknown prop count drops out of a prop filter.
 */
export function patternMatcher(
  filter: PatternFilter,
): (p: TrickPattern | null | undefined) => boolean {
  if (patternFilterCount(filter) === 0) return () => true
  const modes = Object.entries(filter.modes).flatMap(([key, mode]) =>
    mode && mode !== 'include' ? [{ field: patternField(key as FlagFieldKey), mode }] : [],
  )
  const excluded = heightsForState(filter.heights, HEIGHT_EXCLUDE)
  const must = heightsForState(filter.heights, HEIGHT_MUST)
  const periodFilters = periodNarrows(filter.period)
  const [lowest, highest] = filter.heightRange
  const rangeFilters = heightRangeNarrows(filter.heightRange)
  return (p) => {
    if (!p) return false
    if (!modes.every(({ field, mode }) => matchesFilterMode(field.get(p) as boolean, mode))) {
      return false
    }
    if (periodFilters && !matchesPeriod(p.period, filter.period)) return false
    // Every throw in the range: the lowest at or above its bottom, the
    // highest at or below its top unless the top is open.
    if (
      rangeFilters &&
      (Math.min(...p.heights, p.maxHeight) < lowest ||
        (highest < MAX_RANGE_HEIGHT && p.maxHeight > highest))
    ) {
      return false
    }
    if (filter.multiplex && !compare(p.multiplex, filter.multiplex.op, filter.multiplex.value)) {
      return false
    }
    if (excluded.some((h) => p.heights.includes(h))) return false
    if (!must.every((h) => p.heights.includes(h))) return false
    return filter.custom.every(({ field, op, value }) => {
      const f = patternField(field)
      return compare(Number(f.get(p)), op, value)
    })
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const isNumberPair = (v: unknown): v is [number, number] =>
  Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && Number.isFinite(n))
const isFilterMode = (v: unknown): v is FilterMode =>
  v === 'include' || v === 'exclude' || v === 'only'
const isCompareOp = (v: unknown): v is CompareOp => COMPARE_OPS.some((o) => o.value === v)
const isHeightState = (v: unknown): v is HeightState =>
  v === HEIGHT_INCLUDE || v === HEIGHT_EXCLUDE || v === HEIGHT_MUST

/**
 * The fields of a pattern filter that narrow anything, the rest left out:
 * what a link carries, so it stays short. patternFilterFromJson reads it back.
 */
export function patternFilterToJson(f: PatternFilter): Partial<PatternFilter> {
  const out: Partial<PatternFilter> = {}
  if (Object.keys(f.modes).length > 0) out.modes = f.modes
  if (periodNarrows(f.period)) out.period = f.period
  if (heightRangeNarrows(f.heightRange)) out.heightRange = f.heightRange
  if (f.multiplex) out.multiplex = f.multiplex
  if (heightsNarrow(f.heights)) out.heights = f.heights
  if (f.custom.length > 0) out.custom = f.custom
  return out
}

/**
 * A pattern filter read back from a link: each field that is well formed is
 * kept and anything else falls back to not filtering, so an edited or
 * outdated link narrows less rather than breaking the page. Null when it is
 * not an object at all.
 */
export function patternFilterFromJson(value: unknown): PatternFilter | null {
  if (!isRecord(value)) return null
  const f: PatternFilter = { ...emptyPatternFilter, modes: {}, heights: {}, custom: [] }
  if (isRecord(value.modes)) {
    for (const [key, mode] of Object.entries(value.modes)) {
      if (fieldsByKey.get(key)?.kind === 'flag' && isFilterMode(mode)) {
        f.modes[key as FlagFieldKey] = mode
      }
    }
  }
  const p = value.period
  if (
    isRecord(p) &&
    (p.mode === 'range' || p.mode === 'values') &&
    isNumberPair(p.range) &&
    Array.isArray(p.values) &&
    p.values.every((n) => typeof n === 'number') &&
    (p.parity === 'any' || p.parity === 'even' || p.parity === 'odd')
  ) {
    f.period = { mode: p.mode, range: p.range, values: p.values as number[], parity: p.parity }
  }
  if (isNumberPair(value.heightRange)) f.heightRange = value.heightRange
  const m = value.multiplex
  if (isRecord(m) && isCompareOp(m.op) && typeof m.value === 'number') {
    f.multiplex = { op: m.op, value: m.value }
  }
  if (isRecord(value.heights)) {
    for (const [height, state] of Object.entries(value.heights)) {
      if (Number.isInteger(Number(height)) && isHeightState(state))
        f.heights[Number(height)] = state
    }
  }
  if (Array.isArray(value.custom)) {
    for (const c of value.custom) {
      if (
        isRecord(c) &&
        typeof c.field === 'string' &&
        fieldsByKey.has(c.field) &&
        isCompareOp(c.op) &&
        typeof c.value === 'number'
      ) {
        f.custom.push({ field: c.field as PatternFieldKey, op: c.op, value: c.value })
      }
    }
  }
  return f
}
