import { describe, expect, it } from 'vitest'
import type { GeneratedSiteswap } from '../api/types'
import { sortGenerated } from './generatorSort'

const results = [
  { notation: '441', difficulty: 3 },
  { notation: '3', difficulty: 1 },
  { notation: '531', difficulty: 4 },
] as GeneratedSiteswap[]
const order = (columnAccessor: string, direction: 'asc' | 'desc') =>
  sortGenerated(results, { columnAccessor, direction }).map((s) => s.notation)

describe('sortGenerated', () => {
  it('keeps the generated order without a column', () => {
    expect(order('', 'asc')).toEqual(['441', '3', '531'])
  })
  it('sorts by the column, either way', () => {
    expect(order('difficulty', 'asc')).toEqual(['3', '441', '531'])
    expect(order('difficulty', 'desc')).toEqual(['531', '441', '3'])
  })
})
