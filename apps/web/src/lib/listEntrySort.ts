import { trickLabel } from '../api/tricks'
import type { ListEntry } from '../api/types'
import { applyDirection, compareBy } from './tableSort'
import type { SortStatus } from './urlState'

/** The columns a list's items sort by; `position` is the list's own order. */
export type ListEntrySortKey =
  | 'position'
  | 'name'
  | 'siteswap'
  | 'passingInterface'
  | 'props'
  | 'difficulty'
  | 'lastPracticedAt'
  | 'progress'
  | 'createdAt'

/** When the viewer last practiced each trick, by trick id; null for never. */
export type LastPracticed = ReadonlyMap<string, string | null>

/** The list's own order, which the owner can drag into shape. */
export const LIST_ORDER: SortStatus = { columnAccessor: 'position', direction: 'asc' }

/** How far along an entry's goals are on average, 0 to 1; undefined without goals. */
export function goalProgress(e: ListEntry): number | undefined {
  if (e.goals.length === 0) return undefined
  return e.goals.reduce((sum, g) => sum + g.progress, 0) / e.goals.length
}

// A missing value sorts last whichever way round, so a sort by props does
// not open with the tricks that have none, and a note (no trick, nothing to
// sort it by) goes after the tricks. Never practiced is the longest ago, as
// in the library (TrickTable).
const keys = (
  lastPracticed: LastPracticed,
): Record<Exclude<ListEntrySortKey, 'position'>, (e: ListEntry) => string | number | undefined> => {
  const ofTrick =
    (
      key: (
        e: ListEntry & { trick: NonNullable<ListEntry['trick']> },
      ) => string | number | undefined,
    ) =>
    (e: ListEntry) =>
      e.trick ? key({ ...e, trick: e.trick }) : undefined
  return {
    name: ofTrick((e) => trickLabel(e.trick).toLowerCase()),
    siteswap: ofTrick((e) => e.trick.siteswap || undefined),
    passingInterface: (e) => e.passingInterface,
    props: ofTrick((e) => e.trick.props ?? undefined),
    difficulty: ofTrick((e) => e.trick.difficulty ?? undefined),
    lastPracticedAt: ofTrick((e) => {
      const at = lastPracticed.get(e.trick.id)
      return at ? Date.parse(at) : 0
    }),
    progress: goalProgress,
    createdAt: ofTrick((e) => Date.parse(e.createdAt)),
  }
}

/** The sort that puts a list's items in a random order, one per seed. */
export const SHUFFLE = 'shuffle'

/** A small seeded generator (mulberry32), so a shuffle holds until the seed changes. */
function seeded(seed: number): () => number {
  let a = seed | 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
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
export function sortListEntries(
  entries: ListEntry[],
  sort: SortStatus,
  lastPracticed: LastPracticed = new Map(),
  shuffleSeed = 0,
): ListEntry[] {
  if (sort.columnAccessor === SHUFFLE) {
    const random = seeded(shuffleSeed)
    const shuffled = [...entries]
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
    }
    return shuffled
  }
  const key = keys(lastPracticed)[sort.columnAccessor as Exclude<ListEntrySortKey, 'position'>]
  if (!key) return sort.direction === 'desc' ? [...entries].reverse() : entries
  return [...entries].sort((a, b) => {
    const va = key(a)
    const vb = key(b)
    if (va === undefined || vb === undefined) {
      if (va !== vb) return va === undefined ? 1 : -1
      // Neither has one: a trick without goals still goes before a note.
      return Number(!a.trick) - Number(!b.trick)
    }
    return applyDirection(
      compareBy(va, vb, (v) => v),
      sort.direction,
    )
  })
}
