import { describe, expect, it } from 'vitest'
import type { Trick } from '../api/types'
import { HEIGHT_MUST } from './heightStates'
import { emptyPatternFilter } from './patternFilter'
import { pattern } from './examplePatterns'
import {
  advancedFilterCount,
  emptyTrickFilter,
  filterTricks,
  isFiltering,
  maxTrickHeight,
  MIN_FILTER_HEIGHT,
  type TrickRow,
} from './trickFilter'

const trick = (id: string, fields: Partial<Trick>): TrickRow => ({
  trick: {
    id,
    name: null,
    siteswap: null,
    description: null,
    difficulty: null,
    numProps: null,
    props: null,
    prop: null,
    owned: true,
    createdAt: '',
    updatedAt: '',
    ...fields,
  },
})

const rows = [
  trick('a', {
    name: '3 ball cascade',
    siteswap: '3',
    props: 3,
    difficulty: 1,
    pattern: pattern({ heights: [3], maxHeight: 3 }),
  }),
  trick('b', { name: 'Mills Mess', props: 3, difficulty: 5 }),
  trick('c', {
    siteswap: '744',
    props: 5,
    difficulty: 7,
    pattern: pattern({ props: 5, period: 3, heights: [4, 7], maxHeight: 7 }),
  }),
  trick('d', { name: 'Two-count passing' }),
  trick('e', {
    name: 'Multiplex',
    siteswap: '[33]33',
    props: 4,
    pattern: pattern({ props: 4, period: 3, isMultiplex: true, multiplex: 2 }),
  }),
]
const tags = new Map([
  ['a', ['warmup']],
  ['b', ['warmup', 'technical']],
])
const ids = (rs: TrickRow[]) => rs.map((r) => r.trick.id)

describe('filterTricks', () => {
  it('keeps everything without a filter', () => {
    expect(ids(filterTricks(rows, emptyTrickFilter, tags))).toEqual(['a', 'b', 'c', 'd', 'e'])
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
    expect(ids(filterTricks(rows, { ...emptyTrickFilter, props: [3, 5] }, tags))).toEqual([
      'a',
      'b',
      'c',
    ])
    expect(
      ids(filterTricks(rows, { ...emptyTrickFilter, tagIds: ['warmup', 'technical'] }, tags)),
    ).toEqual(['b'])
    expect(ids(filterTricks(rows, { ...emptyTrickFilter, difficulty: [4, 10] }, tags))).toEqual([
      'b',
      'c',
    ])
  })
  it('searches with a regular expression when asked', () => {
    const regex = { ...emptyTrickFilter, regex: true }
    expect(ids(filterTricks(rows, { ...regex, search: '^\\[' }, tags))).toEqual(['e'])
    expect(ids(filterTricks(rows, { ...regex, search: 'mess$' }, tags))).toEqual(['b'])
    expect(ids(filterTricks(rows, { ...regex, search: '[' }, tags))).toEqual([])
  })
  it('narrows by the pattern, dropping tricks without a siteswap once it does', () => {
    const multiplex = { ...emptyPatternFilter, modes: { multiplex: 'only' as const } }
    expect(ids(filterTricks(rows, { ...emptyTrickFilter, pattern: multiplex }, tags))).toEqual([
      'e',
    ])
    const no7 = { ...emptyPatternFilter, heights: { 7: HEIGHT_MUST } }
    expect(ids(filterTricks(rows, { ...emptyTrickFilter, pattern: no7 }, tags))).toEqual(['c'])
  })
})

describe('isFiltering and advancedFilterCount', () => {
  it('counts a narrowed difficulty on the advanced badge, like a pattern filter', () => {
    const f = { ...emptyTrickFilter, difficulty: [3, 10] as [number, number] }
    expect(isFiltering(f)).toBe(true)
    expect(advancedFilterCount(f)).toBe(1)
    expect(
      advancedFilterCount({
        ...f,
        pattern: { ...emptyPatternFilter, modes: { prime: 'only' as const } },
      }),
    ).toBe(2)
  })

  it('leaves the search and the props off the advanced badge', () => {
    const f = {
      ...emptyTrickFilter,
      search: '3',
      props: [3],
      pattern: { ...emptyPatternFilter, modes: { prime: 'only' as const } },
    }
    expect(isFiltering(f)).toBe(true)
    expect(advancedFilterCount(f)).toBe(1)
    expect(advancedFilterCount({ ...f, pattern: emptyPatternFilter })).toBe(0)
  })
})

describe('maxTrickHeight', () => {
  it('reaches the highest throw, but never asks for fewer chips than the plain digits', () => {
    expect(maxTrickHeight(rows)).toBe(MIN_FILTER_HEIGHT)
    const high = trick('f', { siteswap: 'b97531', pattern: pattern({ maxHeight: 11 }) })
    expect(maxTrickHeight([...rows, high])).toBe(11)
  })
})
