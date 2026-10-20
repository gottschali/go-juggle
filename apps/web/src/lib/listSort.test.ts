import { describe, expect, it } from 'vitest'
import type { TrickList } from '../api/types'
import { sortLists } from './listSort'

const list = (
  name: string,
  total: number,
  relative: number,
  createdAt: string,
  itemCount = 0,
): TrickList =>
  ({
    id: name,
    name,
    goals: [],
    itemCount,
    totalCompletion: total,
    relativeCompletion: relative,
    completed: total === 1,
    createdAt,
    updatedAt: createdAt,
  }) as unknown as TrickList

const a = list('b-half', 0.5, 0.6, '2026-01-02', 3)
const b = list('a-done', 1, 1, '2026-01-01', 1)
const c = list('c-half-further', 0.5, 0.9, '2026-01-03', 7)
const names = (ls: TrickList[]) => ls.map((l) => l.name)

describe('sortLists', () => {
  it('orders by completion, then by progress on open goals', () => {
    expect(names(sortLists([a, b, c], 'completion'))).toEqual([
      'a-done',
      'c-half-further',
      'b-half',
    ])
  })

  it('moves finished lists last, keeping the rest in order', () => {
    expect(names(sortLists([b, a, c], 'progress'))).toEqual(['b-half', 'c-half-further', 'a-done'])
  })

  it('orders by name, by creation, and by how many tricks are on them', () => {
    expect(names(sortLists([a, b, c], 'name'))).toEqual(['a-done', 'b-half', 'c-half-further'])
    expect(names(sortLists([a, b, c], 'newest'))).toEqual(['c-half-further', 'b-half', 'a-done'])
    expect(names(sortLists([a, b, c], 'tricks'))).toEqual(['c-half-further', 'b-half', 'a-done'])
  })
})
