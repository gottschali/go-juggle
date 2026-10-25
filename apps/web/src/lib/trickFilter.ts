import type { Trick } from '../api/types'
import {
  HEIGHT_EXCLUDE,
  HEIGHT_INCLUDE,
  HEIGHT_MUST,
  heightsForState,
  type HeightState,
} from './heightStates'
import { matchesSearch } from './search'
import { matchesRotation, parseVanillaThrows } from './siteswapNotation'

/** A trick as tables of tricks show it: with when it was last practiced, if ever. */
export interface TrickRow {
  trick: Trick
  lastPracticedAt?: string | null
}

/** The published difficulty scale; the whole of it doesn't filter. */
export const MIN_DIFFICULTY = 1
export const MAX_DIFFICULTY = 10

/**
 * The period range a filter can ask for. The top of it doesn't filter, so a
 * pattern with more throws than MAX_PERIOD still shows unless the upper
 * bound is pulled down.
 */
export const MIN_PERIOD = 1
export const MAX_PERIOD = 12

/** The highest throw a filter offers chips for when the tricks don't go higher. */
export const MIN_FILTER_HEIGHT = 9

/** What a table of tricks is narrowed down to. Empty fields don't filter. */
export interface TrickFilter {
  /**
   * Matched loosely (see matchesSearch) against the name and the
   * siteswap, and against every rotation of the siteswap: 1663 finds the
   * trick kept as 6631.
   */
  search: string
  /** Prop counts to keep; a trick without one never matches a non-empty list. */
  props: number[]
  /** Tags a trick must all carry. */
  tagIds: string[]
  /** Published difficulty range, inclusive; the full 1-10 range doesn't filter. */
  difficulty: [number, number]
  /** Throws in the pattern, inclusive; the full range doesn't filter. */
  period: [number, number]
  /** Throw heights the pattern must leave out (exclude) or use (must). */
  heights: Record<number, HeightState>
}

export const emptyTrickFilter: TrickFilter = {
  search: '',
  props: [],
  tagIds: [],
  difficulty: [MIN_DIFFICULTY, MAX_DIFFICULTY],
  period: [MIN_PERIOD, MAX_PERIOD],
  heights: {},
}

const difficultyNarrows = ([lo, hi]: [number, number]) => lo > MIN_DIFFICULTY || hi < MAX_DIFFICULTY
const periodNarrows = ([lo, hi]: [number, number]) => lo > MIN_PERIOD || hi < MAX_PERIOD
const heightsNarrow = (heights: Record<number, HeightState>) =>
  Object.values(heights).some((state) => state !== HEIGHT_INCLUDE)

export const isFiltering = (f: TrickFilter) =>
  f.search.trim() !== '' ||
  f.props.length > 0 ||
  f.tagIds.length > 0 ||
  difficultyNarrows(f.difficulty) ||
  periodNarrows(f.period) ||
  heightsNarrow(f.heights)

/**
 * How many of the filters that live in the advanced dialog are narrowing a
 * table, for the badge on the button that opens it. The height chips count
 * as one filter however many of them are set.
 */
export const advancedFilterCount = (f: TrickFilter) =>
  (periodNarrows(f.period) ? 1 : 0) + (heightsNarrow(f.heights) ? 1 : 0)

/** The rows matching filter; tagsByTrick maps a trick id to the ids of its tags. */
export function filterTricks<R extends TrickRow>(
  rows: R[],
  filter: TrickFilter,
  tagsByTrick: Map<string, string[]>,
): R[] {
  const search = filter.search.trim()
  const [minDifficulty, maxDifficulty] = filter.difficulty
  const difficultyFilters = difficultyNarrows(filter.difficulty)
  const [minPeriod, maxPeriod] = filter.period
  const periodFilters = periodNarrows(filter.period)
  const excludedHeights = heightsForState(filter.heights, HEIGHT_EXCLUDE)
  const mustHeights = heightsForState(filter.heights, HEIGHT_MUST)
  // The pattern filters read the throws, which only plain vanilla notation
  // gives: a trick without one (no siteswap, or a multiplex/sync pattern)
  // drops out as soon as one of them is on, the way an unknown prop count
  // drops out of a prop filter.
  const patternFilters = periodFilters || excludedHeights.length > 0 || mustHeights.length > 0
  return rows.filter(({ trick }) => {
    if (
      search &&
      !matchesSearch(`${trick.name ?? ''}\n${trick.siteswap ?? ''}`, search) &&
      !(trick.siteswap && matchesRotation(trick.siteswap, search))
    ) {
      return false
    }
    if (filter.props.length > 0 && (trick.props == null || !filter.props.includes(trick.props)))
      return false
    if (filter.tagIds.length > 0) {
      const tags = tagsByTrick.get(trick.id) ?? []
      if (!filter.tagIds.every((id) => tags.includes(id))) return false
    }
    if (
      difficultyFilters &&
      (trick.difficulty == null ||
        trick.difficulty < minDifficulty ||
        trick.difficulty > maxDifficulty)
    ) {
      return false
    }
    if (patternFilters) {
      const throws = trick.siteswap ? parseVanillaThrows(trick.siteswap) : null
      if (throws === null) return false
      // At MAX_PERIOD the upper bound is open: longer patterns stay.
      if (
        periodFilters &&
        (throws.length < minPeriod || (maxPeriod < MAX_PERIOD && throws.length > maxPeriod))
      ) {
        return false
      }
      if (excludedHeights.some((h) => throws.includes(h))) return false
      if (!mustHeights.every((h) => throws.includes(h))) return false
    }
    return true
  })
}

/** The throw heights chips should cover for these rows: 0 up to the highest thrown, never less than MIN_FILTER_HEIGHT. */
export function maxTrickHeight(rows: TrickRow[]): number {
  let max = MIN_FILTER_HEIGHT
  for (const { trick } of rows) {
    const throws = trick.siteswap ? parseVanillaThrows(trick.siteswap) : null
    if (throws) max = Math.max(max, ...throws)
  }
  return max
}
