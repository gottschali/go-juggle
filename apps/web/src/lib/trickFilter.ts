import type { Trick } from '../api/types'
import { matchesSearch } from './search'
import { matchesRotation } from './siteswapNotation'

/** A trick as tables of tricks show it: with when it was last practiced, if ever. */
export interface TrickRow {
  trick: Trick
  lastPracticedAt?: string | null
}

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
}

export const emptyTrickFilter: TrickFilter = {
  search: '',
  props: [],
  tagIds: [],
  difficulty: [1, 10],
}

export const isFiltering = (f: TrickFilter) =>
  f.search.trim() !== '' ||
  f.props.length > 0 ||
  f.tagIds.length > 0 ||
  f.difficulty[0] > 1 ||
  f.difficulty[1] < 10

/** The rows matching filter; tagsByTrick maps a trick id to the ids of its tags. */
export function filterTricks<R extends TrickRow>(
  rows: R[],
  filter: TrickFilter,
  tagsByTrick: Map<string, string[]>,
): R[] {
  const search = filter.search.trim()
  const [minDifficulty, maxDifficulty] = filter.difficulty
  const difficultyFilters = minDifficulty > 1 || maxDifficulty < 10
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
    return true
  })
}
