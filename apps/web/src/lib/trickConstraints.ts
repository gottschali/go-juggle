import type { TrickConstraints } from '../api/types'
import { HEIGHT_EXCLUDE, HEIGHT_INCLUDE, HEIGHT_MUST, type HeightState } from './heightStates'
import {
  COMPARE_OPS,
  emptyPatternFilter,
  emptyPeriodFilter,
  heightRangeNarrows,
  MAX_RANGE_HEIGHT,
  MIN_RANGE_HEIGHT,
  PATTERN_FIELDS,
  patternField,
  type CompareOp,
  type FilterMode,
  type FlagFieldKey,
  type PatternFieldKey,
  type PatternFilter,
} from './patternFilter'
import { propKinds, propLabels } from './props'
import { throwToChar } from './siteswapNotation'
import { emptyTrickFilter, isFiltering, MAX_DIFFICULTY, type TrickFilter } from './trickFilter'
import i18next from 'i18next'

// Training constraints (#147) are a trick table's filter without its text
// search, stored on a practice session or template. The server matches
// them in Go (internal/service/trick_constraints.go); the shared cases in
// internal/service/testdata/trick_constraints_cases.json keep the two the
// same filter.

/** Constraints as the server may send them: fields can be missing. */
export type PartialConstraints = {
  [K in keyof TrickConstraints]?: K extends 'pattern'
    ? Partial<TrickConstraints['pattern']>
    : TrickConstraints[K]
}

const FILTER_MODES: FilterMode[] = ['include', 'exclude', 'only']
const HEIGHT_STATES: HeightState[] = [HEIGHT_INCLUDE, HEIGHT_EXCLUDE, HEIGHT_MUST]
const OPS = new Set<string>(COMPARE_OPS.map((o) => o.value))
const FIELD_KEYS = new Set<string>(PATTERN_FIELDS.map((f) => f.key))

const pair = (v: number[] | null | undefined, fallback: [number, number]): [number, number] =>
  v && v.length === 2 ? [v[0], v[1]] : fallback

/**
 * Constraints as a trick filter, ready for filterTricks and the filter
 * controls. Missing fields don't filter; what the filter doesn't know (an
 * unknown field, mode or height) is dropped rather than misread.
 */
export function constraintsToFilter(c: PartialConstraints | null | undefined): TrickFilter {
  if (!c) return emptyTrickFilter
  const p = c.pattern ?? {}
  const modes: PatternFilter['modes'] = {}
  for (const [key, mode] of Object.entries(p.modes ?? {})) {
    if (
      FIELD_KEYS.has(key) &&
      patternField(key as PatternFieldKey).kind === 'flag' &&
      FILTER_MODES.includes(mode as FilterMode)
    ) {
      modes[key as FlagFieldKey] = mode as FilterMode
    }
  }
  const heights: Record<number, HeightState> = {}
  for (const [h, state] of Object.entries(p.heights ?? {})) {
    const n = Number(h)
    if (Number.isInteger(n) && n >= 0 && HEIGHT_STATES.includes(state as HeightState)) {
      heights[n] = state as HeightState
    }
  }
  const period = p.period
  return {
    ...emptyTrickFilter,
    props: c.props ?? [],
    propKinds: (c.propKinds ?? []).filter((k) => propKinds.includes(k)),
    tagIds: c.tagIds ?? [],
    difficulty: pair(c.difficulty, emptyTrickFilter.difficulty),
    pattern: {
      ...emptyPatternFilter,
      modes,
      heights,
      period: period
        ? {
            mode: period.mode,
            range: pair(period.range, emptyPeriodFilter.range),
            values: period.values ?? [],
            parity: period.parity,
          }
        : emptyPeriodFilter,
      heightRange: pair(p.heightRange, emptyPatternFilter.heightRange),
      multiplex:
        p.multiplex && OPS.has(p.multiplex.op)
          ? { op: p.multiplex.op as CompareOp, value: p.multiplex.value }
          : null,
      custom: (p.custom ?? []).flatMap((cond) =>
        FIELD_KEYS.has(cond.field) && OPS.has(cond.op)
          ? [{ field: cond.field as PatternFieldKey, op: cond.op as CompareOp, value: cond.value }]
          : [],
      ),
    },
  }
}

/** A filter as constraints to store, without its text search; undefined when it keeps nothing out. */
export function filterToConstraints(f: TrickFilter): TrickConstraints | undefined {
  const withoutSearch = { ...f, search: '', regex: false }
  if (!isFiltering(withoutSearch)) return undefined
  const { modes, period, heightRange, multiplex, heights, custom } = f.pattern
  return {
    props: f.props,
    ...(f.propKinds.length > 0 ? { propKinds: f.propKinds } : {}),
    tagIds: f.tagIds,
    difficulty: [...f.difficulty],
    pattern: {
      modes: Object.fromEntries(Object.entries(modes).filter(([, m]) => m && m !== 'include')),
      period: { ...period, range: [...period.range] },
      ...(heightRangeNarrows(heightRange) ? { heightRange: [...heightRange] } : {}),
      ...(multiplex ? { multiplex } : {}),
      heights: Object.fromEntries(
        Object.entries(heights)
          .filter(([, s]) => s !== HEIGHT_INCLUDE)
          .map(([h, s]) => [String(h), s]),
      ),
      custom,
    },
  }
}

const OP_LABELS = Object.fromEntries(COMPARE_OPS.map((o) => [o.value, o.label])) as Record<
  CompareOp,
  string
>

/** "3, 4 or 5" */
const either = (items: (string | number)[]) =>
  items.length <= 1
    ? items.join('')
    : i18next.t('filters.constraints.itemsVal', {
        items: items.slice(0, -1).join(', '),
        val: items[items.length - 1],
      })

/**
 * A filter as short phrases, one per filter that narrows: what a session's
 * constraints say at a glance ("3 or 4 props", "uses 4", "no multiplex").
 * tagName names a tag id; an unknown one is left out.
 */
export function describeFilter(
  f: TrickFilter,
  tagName: (id: string) => string | undefined,
): string[] {
  const out: string[] = []
  if (f.props.length > 0) {
    out.push(
      `${either([...f.props].sort((a, b) => a - b))} ${f.props.length === 1 && f.props[0] === 1 ? 'prop' : 'props'}`,
    )
  }
  if (f.propKinds.length > 0) {
    out.push(
      i18next.t('filters.constraints.withProps', {
        props: either(f.propKinds.map((k) => propLabels[k].toLowerCase())),
      }),
    )
  }
  const tags = f.tagIds.map(tagName).filter((t): t is string => !!t)
  if (tags.length > 0)
    out.push(i18next.t('filters.constraints.taggedTags', { tags: tags.join(' and ') }))
  const [lo, hi] = f.difficulty
  if (lo > emptyTrickFilter.difficulty[0] || hi < emptyTrickFilter.difficulty[1]) {
    out.push(
      lo === hi
        ? i18next.t('common.difficultyNM', { n: lo, m: MAX_DIFFICULTY })
        : i18next.t('filters.constraints.difficultyLoHi', { lo, hi }),
    )
  }
  const p = f.pattern
  const { mode, range, values, parity } = p.period
  const parityWord = parity === 'any' ? '' : `${parity} `
  if (mode === 'values' && values.length > 0) {
    out.push(`${parityWord}period ${either(values)}`)
  } else if (
    mode === 'range' &&
    (range[0] > emptyPeriodFilter.range[0] || range[1] < emptyPeriodFilter.range[1])
  ) {
    const top = range[1] >= emptyPeriodFilter.range[1] ? `${range[1]}+` : String(range[1])
    out.push(
      range[0] === range[1]
        ? `${parityWord}period ${range[0]}`
        : `${parityWord}period ${range[0]}-${top}`,
    )
  } else if (parity !== 'any') {
    out.push(i18next.t('filters.constraints.parityPeriod', { parity }))
  }
  const [lowest, highest] = p.heightRange
  if (heightRangeNarrows(p.heightRange)) {
    const top = highest >= MAX_RANGE_HEIGHT ? null : throwToChar(highest)
    out.push(
      lowest <= MIN_RANGE_HEIGHT
        ? i18next.t('filters.constraints.throwsUp', { top })
        : top === null
          ? i18next.t('filters.constraints.throwsThrowToChar', {
              throwToChar: throwToChar(lowest),
            })
          : lowest === highest
            ? i18next.t('filters.constraints.throwsTop', { top })
            : i18next.t('filters.constraints.throwsThrowToCharTop', {
                throwToChar: throwToChar(lowest),
                top,
              }),
    )
  }
  const heights = Object.entries(p.heights)
  const must = heights.filter(([, s]) => s === HEIGHT_MUST).map(([h]) => throwToChar(Number(h)))
  const excluded = heights
    .filter(([, s]) => s === HEIGHT_EXCLUDE)
    .map(([h]) => throwToChar(Number(h)))
  if (must.length > 0)
    out.push(i18next.t('filters.constraints.usesMust', { must: must.join(', ') }))
  if (excluded.length > 0)
    out.push(i18next.t('filters.constraints.noValue', { value: excluded.join(', ') }))
  for (const [key, m] of Object.entries(p.modes)) {
    if (!m || m === 'include') continue
    const label = patternField(key as PatternFieldKey).label
    out.push(
      m === 'only'
        ? i18next.t('filters.constraints.label', { label: label.toLowerCase() })
        : i18next.t('filters.constraints.noValue', { value: label.toLowerCase() }),
    )
  }
  if (p.multiplex)
    out.push(
      i18next.t('filters.constraints.multiplexValValue', {
        val: OP_LABELS[p.multiplex.op],
        value: p.multiplex.value,
      }),
    )
  for (const c of p.custom) {
    const field = patternField(c.field)
    out.push(
      field.kind === 'flag'
        ? `${(c.op === '!=') === (c.value === 1) ? 'not ' : ''}${field.label.toLowerCase()}`
        : `${field.label.toLowerCase()} ${OP_LABELS[c.op]} ${c.value}`,
    )
  }
  return out
}
