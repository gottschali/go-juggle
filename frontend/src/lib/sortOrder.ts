// Sort-order model for the siteswap Generator.
//
// The backend `/generate` endpoint accepts an ordered `sorters` spec of the form
// `key=direction,key=direction`, where order is priority: each criterion breaks
// the ties left by the one before it. The service always appends `notation=asc`
// as a final tiebreaker, so it does not need to be part of the user's list.

export type SortKey =
  | 'props'
  | 'period'
  | 'height'
  | 'excited'
  | 'prime'
  | 'notation'
  | 'difficulty'

export type SortDirection = 'asc' | 'desc'

export interface SortCriterion {
  key: SortKey
  direction: SortDirection
}

/** Every key the backend's parseSortSpec accepts, in canonical order. */
export const SORT_KEYS: SortKey[] = [
  'props',
  'period',
  'height',
  'excited',
  'prime',
  'notation',
  'difficulty',
]

/** Human-friendly labels for each sort key. */
export const SORT_KEY_LABELS: Record<SortKey, string> = {
  props: 'Props',
  period: 'Period',
  height: 'Height',
  excited: 'Excited',
  prime: 'Prime',
  notation: 'Notation',
  difficulty: 'Difficulty Heuristic',
}

/** The default sort applied before any user changes. */
export const DEFAULT_SORTERS: SortCriterion[] = [
  { key: 'height', direction: 'asc' },
  { key: 'excited', direction: 'asc' },
]

/** Serialize criteria into the backend's `key=direction,...` query string. */
export function serializeSorters(criteria: SortCriterion[]): string {
  return criteria.map(({ key, direction }) => `${key}=${direction}`).join(',')
}

/** Parse the `key=direction,...` query string back into sort criteria. */
export function parseSorters(spec: string): SortCriterion[] {
  if (!spec) return []
  const criteria: SortCriterion[] = []
  for (const pair of spec.split(',')) {
    const [key, direction] = pair.split('=') as [string, string | undefined]
    if (!SORT_KEYS.includes(key as SortKey)) continue
    criteria.push({ key: key as SortKey, direction: direction === 'desc' ? 'desc' : 'asc' })
  }
  return criteria
}
