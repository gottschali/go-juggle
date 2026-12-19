import { describe, expect, it } from 'vitest'
import type { ListEntry } from '../api/types'
import { isListOrder, LIST_ORDER, SHUFFLE, sortListEntries } from './listEntrySort'

const entry = (
  position: string,
  trick: { name?: string; siteswap?: string; props?: number; difficulty?: number },
  createdAt = '2026-01-01T00:00:00Z',
  progress: number[] = [],
) =>
  ({
    id: position,
    kind: 'trick',
    position,
    createdAt,
    goals: progress.map((p) => ({ progress: p })),
    trick: { id: position, ...trick },
  }) as unknown as ListEntry

const note = (position: string) =>
  ({
    id: position,
    kind: 'note',
    position,
    note: 'a note',
    createdAt: '2026-01-01T00:00:00Z',
    goals: [],
  }) as ListEntry

// In list order, as the API sends them.
const entries = [
  entry('a0', { name: 'Mills Mess', siteswap: '3', props: 3, difficulty: 5 }),
  entry('a1', { siteswap: '531', props: 3, difficulty: 3 }),
  entry('a2', { name: 'box', siteswap: '(4,2x)(2x,4)', props: 3 }),
  entry('a3', { name: 'Cascade', siteswap: '3', props: 3, difficulty: 1 }),
]
const positions = (es: ListEntry[]) => es.map((e) => e.position)

describe('sortListEntries', () => {
  it("keeps the list's order for position, and reverses it descending", () => {
    expect(sortListEntries(entries, LIST_ORDER)).toBe(entries)
    expect(positions(sortListEntries(entries, { ...LIST_ORDER, direction: 'desc' }))).toEqual([
      'a3',
      'a2',
      'a1',
      'a0',
    ])
  })

  it('sorts by name ignoring case, a nameless trick by its siteswap', () => {
    expect(
      positions(sortListEntries(entries, { columnAccessor: 'name', direction: 'asc' })),
    ).toEqual(['a1', 'a2', 'a3', 'a0'])
  })

  it('puts a trick missing the value last in either direction', () => {
    for (const direction of ['asc', 'desc'] as const) {
      const sorted = sortListEntries(entries, { columnAccessor: 'difficulty', direction })
      expect(sorted.at(-1)?.position).toBe('a2')
    }
    expect(
      positions(sortListEntries(entries, { columnAccessor: 'difficulty', direction: 'desc' })),
    ).toEqual(['a0', 'a1', 'a3', 'a2'])
  })

  it("breaks ties by the list's order", () => {
    expect(
      positions(sortListEntries(entries, { columnAccessor: 'props', direction: 'desc' })),
    ).toEqual(['a0', 'a1', 'a2', 'a3'])
    expect(
      positions(sortListEntries(entries, { columnAccessor: 'siteswap', direction: 'asc' })),
    ).toEqual(['a2', 'a0', 'a3', 'a1'])
  })

  it('sorts by date added, goal progress (none last) and last practiced (never first)', () => {
    const es = [
      entry('a0', {}, '2026-03-01T00:00:00Z', [0.5, 1]),
      entry('a1', {}, '2026-01-01T00:00:00Z'),
      entry('a2', {}, '2026-02-01T00:00:00Z', [0.2]),
    ]
    expect(
      positions(sortListEntries(es, { columnAccessor: 'createdAt', direction: 'desc' })),
    ).toEqual(['a0', 'a2', 'a1'])
    expect(
      positions(sortListEntries(es, { columnAccessor: 'progress', direction: 'asc' })),
    ).toEqual(['a2', 'a0', 'a1'])
    const practiced = new Map([
      ['a0', '2026-04-02T00:00:00Z'],
      ['a2', '2026-04-01T00:00:00Z'],
    ])
    expect(
      positions(
        sortListEntries(es, { columnAccessor: 'lastPracticedAt', direction: 'asc' }, practiced),
      ),
    ).toEqual(['a1', 'a2', 'a0'])
  })

  it('puts notes after the tricks in every sort but the list order', () => {
    const es = [note('Z0'), ...entries]
    for (const columnAccessor of ['name', 'props', 'createdAt', 'progress', 'lastPracticedAt']) {
      for (const direction of ['asc', 'desc'] as const) {
        expect(sortListEntries(es, { columnAccessor, direction }).at(-1)?.position).toBe('Z0')
      }
    }
    expect(sortListEntries(es, LIST_ORDER)[0].position).toBe('Z0')
  })

  it("treats an unknown column as the list's order", () => {
    expect(sortListEntries(entries, { columnAccessor: 'nope', direction: 'asc' })).toBe(entries)
  })
})

describe('shuffle', () => {
  const shuffle = { columnAccessor: SHUFFLE, direction: 'asc' } as const

  it('keeps every entry and holds for a seed', () => {
    const a = sortListEntries(entries, shuffle, new Map(), 7)
    expect(a).toHaveLength(entries.length)
    expect(new Set(a)).toEqual(new Set(entries))
    expect(sortListEntries(entries, shuffle, new Map(), 7)).toEqual(a)
  })

  it('differs from one seed to the next', () => {
    const orders = new Set(
      [1, 2, 3, 4, 5].map((seed) =>
        sortListEntries(entries, shuffle, new Map(), seed)
          .map((e) => e.position)
          .join(),
      ),
    )
    expect(orders.size).toBeGreaterThan(1)
  })
})

describe('isListOrder', () => {
  it('is only position ascending', () => {
    expect(isListOrder(LIST_ORDER)).toBe(true)
    expect(isListOrder({ ...LIST_ORDER, direction: 'desc' })).toBe(false)
    expect(isListOrder({ columnAccessor: 'name', direction: 'asc' })).toBe(false)
  })
})
