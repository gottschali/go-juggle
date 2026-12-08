import { trickLabel } from '../api/tricks'
import type { ListEntry } from '../api/types'
import { applyDirection, compareBy } from './tableSort'
import type { SortStatus } from './urlState'

/** The columns a list's items sort by; `position` is the list's own order. */
export type ListEntrySortKey = 'position' | 'name' | 'siteswap' | 'props' | 'difficulty'

/** The list's own order, which the owner can drag into shape. */
export const LIST_ORDER: SortStatus = { columnAccessor: 'position', direction: 'asc' }

// A missing value sorts last whichever way round, so a sort by props does
// not open with the tricks that have none.
const keys: Record<
  Exclude<ListEntrySortKey, 'position'>,
  (e: ListEntry) => string | number | undefined
> = {
  name: (e) => trickLabel(e.trick).toLowerCase(),
  siteswap: (e) => e.trick.siteswap || undefined,
  props: (e) => e.trick.props ?? undefined,
  difficulty: (e) => e.trick.difficulty ?? undefined,
}

/** Whether sort is the list's own order (the only one a drag can change). */
export function isListOrder(sort: SortStatus): boolean {
  return sort.columnAccessor === 'position' && sort.direction === 'asc'
}

/**
 * A list's items, given in the list's own order (as the API sends them),
 * in the order sort asks for: `position` is the list's order, an unknown
 * column too. Ties keep the list's order, so a sort is the same from one
 * load to the next.
 */
export function sortListEntries(entries: ListEntry[], sort: SortStatus): ListEntry[] {
  const key = keys[sort.columnAccessor as Exclude<ListEntrySortKey, 'position'>]
  if (!key) return sort.direction === 'desc' ? [...entries].reverse() : entries
  return [...entries].sort((a, b) => {
    const va = key(a)
    const vb = key(b)
    if (va === undefined || vb === undefined) {
      if (va !== vb) return va === undefined ? 1 : -1
    } else {
      return applyDirection(
        compareBy(va, vb, (v) => v),
        sort.direction,
      )
    }
    return 0
  })
}
