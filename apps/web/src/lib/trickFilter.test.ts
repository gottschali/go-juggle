import { describe, expect, it } from 'vitest'
import type { Trick } from '../api/types'
import { emptyTrickFilter, filterTricks, isFiltering, type TrickRow } from './trickFilter'

const trick = (id: string, fields: Partial<Trick>): TrickRow => ({
  trick: {
    id,
    name: null,
    siteswap: null,
    description: null,
    difficulty: null,
    numProps: null,
    props: null,
    owned: true,
    createdAt: '',
    updatedAt: '',
    ...fields,
  },
})

const rows = [
  trick('a', { name: '3 ball cascade', siteswap: '3', props: 3, difficulty: 1 }),
  trick('b', { name: 'Mills Mess', props: 3, difficulty: 5 }),
  trick('c', { siteswap: '744', props: 5, difficulty: 7 }),
  trick('d', { name: 'Two-count passing' }),
]
const tags = new Map([
  ['a', ['warmup']],
  ['b', ['warmup', 'technical']],
])
const ids = (rs: TrickRow[]) => rs.map((r) => r.trick.id)

describe('filterTricks', () => {
  it('keeps everything without a filter', () => {
    expect(ids(filterTricks(rows, emptyTrickFilter, tags))).toEqual(['a', 'b', 'c', 'd'])
    expect(isFiltering(emptyTrickFilter)).toBe(false)
  })
  it('searches names and siteswaps', () => {
    expect(ids(filterTricks(rows, { ...emptyTrickFilter, search: 'MESS' }, tags))).toEqual(['b'])
    expect(ids(filterTricks(rows, { ...emptyTrickFilter, search: '74' }, tags))).toEqual(['c'])
  })
  it('searches the rotations of a siteswap', () => {
    expect(ids(filterTricks(rows, { ...emptyTrickFilter, search: '447' }, tags))).toEqual(['c'])
    expect(ids(filterTricks(rows, { ...emptyTrickFilter, search: '474' }, tags))).toEqual(['c'])
    expect(ids(filterTricks(rows, { ...emptyTrickFilter, search: '477' }, tags))).toEqual([])
  })
  it('filters by props, all given tags, and difficulty', () => {
    expect(ids(filterTricks(rows, { ...emptyTrickFilter, props: [5] }, tags))).toEqual(['c'])
    expect(
      ids(filterTricks(rows, { ...emptyTrickFilter, tagIds: ['warmup', 'technical'] }, tags)),
    ).toEqual(['b'])
    expect(ids(filterTricks(rows, { ...emptyTrickFilter, difficulty: [4, 10] }, tags))).toEqual([
      'b',
      'c',
    ])
  })
})
