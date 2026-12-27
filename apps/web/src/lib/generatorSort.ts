import type { GeneratedSiteswap } from '../api/types'
import { applyDirection, compareBy } from './tableSort'
import type { SortStatus } from './urlState'

/** What each column of the generator's results sorts by. */
const KEYS: Partial<Record<string, (s: GeneratedSiteswap) => string | number | boolean>> = {
  notation: (s) => s.notation,
  props: (s) => s.props ?? 0,
  period: (s) => s.period ?? 0,
  max_height: (s) => s.max_height ?? 0,
  difficulty: (s) => s.difficulty ?? 0,
  is_prime: (s) => Boolean(s.is_prime),
  is_excited: (s) => Boolean(s.is_excited),
  is_single_orbit: (s) => Boolean(s.is_single_orbit),
  multiplex: (s) => s.multiplex ?? 0,
  passing_interface: (s) => s.passing_interface ?? '',
}

/** The results by the column sorted by, or as generated without one (''). */
export function sortGenerated(siteswaps: GeneratedSiteswap[], sort: SortStatus) {
  const key = KEYS[sort.columnAccessor]
  if (!key) return siteswaps
  return siteswaps.toSorted((a, b) => applyDirection(compareBy(a, b, key), sort.direction))
}
