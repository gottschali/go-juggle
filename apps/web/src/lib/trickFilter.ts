import type { Trick } from '../api/types'
import {
  emptyPatternFilter,
  patternFilterCount,
  patternMatcher,
  type PatternFilter,
} from './patternFilter'
import { practiceFilterRequest, type PracticeFilterFields } from './practiceFilter'
import type { PropKind } from './props'
import { compilePatternQuery } from './search'

/** A trick as tables of tricks show it: with when it was last practiced, if ever. */
export interface TrickRow {
  trick: Trick
  lastPracticedAt?: string | null
}

/** The published difficulty scale; the whole of it doesn't filter. */
export const MIN_DIFFICULTY = 1
export const MAX_DIFFICULTY = 10

/** The highest throw a filter offers chips for when the tricks don't go higher. */
export const MIN_FILTER_HEIGHT = 9

/** What a table of tricks is narrowed down to. Empty fields don't filter. */
export interface TrickFilter {
  /**
   * Matched against the name and the siteswap the way the generator's
   * notation filter matches (compilePatternQuery): loosely, and against
   * every rotation of the siteswap (1663 finds the trick kept as 6631), or
   * as a regular expression when `regex` is on.
   */
  search: string
  regex: boolean
  /** Prop counts to keep; a trick without one never matches a non-empty list. */
  props: number[]
  /**
   * Prop kinds to keep (doc/adr/0014). A trick without a prop is done with
   * anything, so it matches every list.
   */
  propKinds: PropKind[]
  /** Tags a trick must all carry. */
  tagIds: string[]
  /** Published difficulty range, inclusive; the full 1-10 range doesn't filter. */
  difficulty: [number, number]
  /** The advanced dialog's pattern filters, over the facts of the trick's siteswap. */
  pattern: PatternFilter
  /** Present only on tables that offer personal practice filters. */
  practice?: PracticeFilterFields
}

export const emptyTrickFilter: TrickFilter = {
  search: '',
  regex: false,
  props: [],
  propKinds: [],
  tagIds: [],
  difficulty: [MIN_DIFFICULTY, MAX_DIFFICULTY],
  pattern: emptyPatternFilter,
}

export const difficultyNarrows = ([lo, hi]: [number, number]) =>
  lo > MIN_DIFFICULTY || hi < MAX_DIFFICULTY

export const isFiltering = (f: TrickFilter) =>
  f.search.trim() !== '' || f.props.length > 0 || f.tagIds.length > 0 || advancedFilterCount(f) > 0

/** How many advanced filters are applied, for the badge on the dialog's button. */
export function advancedFilterCount(f: TrickFilter) {
  const practice = practiceFilterRequest(f.practice ?? {})
  return (
    patternFilterCount(f.pattern) +
    Number(f.propKinds.length > 0) +
    Number(difficultyNarrows(f.difficulty)) +
    Number(Boolean(practice.record)) +
    Number(Boolean(practice.practiced))
  )
}

/** The rows matching filter; tagsByTrick maps a trick id to the ids of its tags. */
export function filterTricks<R extends TrickRow>(
  rows: R[],
  filter: TrickFilter,
  tagsByTrick: Map<string, string[]>,
  practiceMatches?: ReadonlySet<string>,
): R[] {
  const query = compilePatternQuery({ text: filter.search, regex: filter.regex })
  const [minDifficulty, maxDifficulty] = filter.difficulty
  const difficultyFilters = difficultyNarrows(filter.difficulty)
  const matchesPattern = patternMatcher(filter.pattern)
  return rows.filter(({ trick }) => {
    if (practiceMatches && !practiceMatches.has(trick.id)) return false
    if (!query.matches(trick.siteswap, trick.name)) return false
    if (filter.props.length > 0 && (trick.props == null || !filter.props.includes(trick.props)))
      return false
    if (filter.propKinds.length > 0 && trick.prop != null && !filter.propKinds.includes(trick.prop))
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
    return matchesPattern(trick.pattern)
  })
}

/** The throw heights chips should cover for these rows: 0 up to the highest thrown, never less than MIN_FILTER_HEIGHT. */
export function maxTrickHeight(rows: TrickRow[]): number {
  let max = MIN_FILTER_HEIGHT
  for (const { trick } of rows) {
    if (trick.pattern) max = Math.max(max, trick.pattern.maxHeight)
  }
  return max
}
