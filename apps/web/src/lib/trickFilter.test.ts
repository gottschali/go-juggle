import { describe, expect, it } from 'vitest'
import type { Trick } from '../api/types'
import { HEIGHT_EXCLUDE, HEIGHT_MUST } from './heightStates'
import {
  advancedFilterCount,
  emptyTrickFilter,
  filterTricks,
  isFiltering,
  MAX_PERIOD,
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
  trick('e', { name: 'Multiplex', siteswap: '[33]33', props: 4 }),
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
  it('filters by period, counting the throws of the pattern', () => {
    expect(ids(filterTricks(rows, { ...emptyTrickFilter, period: [3, MAX_PERIOD] }, tags))).toEqual(
      ['c'],
    )
    expect(ids(filterTricks(rows, { ...emptyTrickFilter, period: [1, 1] }, tags))).toEqual(['a'])
  })
  it('filters by the throw heights the pattern uses', () => {
    expect(
      ids(filterTricks(rows, { ...emptyTrickFilter, heights: { 7: HEIGHT_MUST } }, tags)),
    ).toEqual(['c'])
    expect(
      ids(filterTricks(rows, { ...emptyTrickFilter, heights: { 4: HEIGHT_EXCLUDE } }, tags)),
    ).toEqual(['a'])
    expect(
      ids(
        filterTricks(
          rows,
          { ...emptyTrickFilter, heights: { 4: HEIGHT_MUST, 7: HEIGHT_MUST } },
          tags,
        ),
      ),
    ).toEqual(['c'])
  })
  it('drops tricks whose pattern it cannot read once a pattern filter is on', () => {
    // No siteswap at all ('b', 'd') or notation that isn't plain vanilla ('e').
    expect(ids(filterTricks(rows, { ...emptyTrickFilter, period: [1, 3] }, tags))).toEqual([
      'a',
      'c',
    ])
    expect(
      ids(filterTricks(rows, { ...emptyTrickFilter, heights: { 9: HEIGHT_EXCLUDE } }, tags)),
    ).toEqual(['a', 'c'])
  })
  it('leaves a pattern longer than the top of the period range alone', () => {
    const long = [trick('f', { siteswap: '9'.repeat(MAX_PERIOD + 3) })]
    expect(
      ids(filterTricks(long, { ...emptyTrickFilter, heights: { 9: HEIGHT_MUST } }, tags)),
    ).toEqual(['f'])
    expect(
      ids(filterTricks(long, { ...emptyTrickFilter, period: [1, MAX_PERIOD - 1] }, tags)),
    ).toEqual([])
    // Raising the lower bound keeps the top open.
    expect(ids(filterTricks(long, { ...emptyTrickFilter, period: [2, MAX_PERIOD] }, tags))).toEqual(
      ['f'],
    )
  })
})

describe('isFiltering and advancedFilterCount', () => {
  it('counts the pattern filters that narrow a table', () => {
    expect(advancedFilterCount(emptyTrickFilter)).toBe(0)
    expect(isFiltering({ ...emptyTrickFilter, period: [2, MAX_PERIOD] })).toBe(true)
    expect(advancedFilterCount({ ...emptyTrickFilter, period: [2, MAX_PERIOD] })).toBe(1)
    // However many chips are set, the height filter counts once.
    const heights = { 3: HEIGHT_EXCLUDE, 5: HEIGHT_MUST }
    expect(advancedFilterCount({ ...emptyTrickFilter, period: [2, MAX_PERIOD], heights })).toBe(2)
    expect(advancedFilterCount({ ...emptyTrickFilter, heights })).toBe(1)
    // The filter bar's own fields stay out of the dialog's badge.
    expect(advancedFilterCount({ ...emptyTrickFilter, search: '3', props: [3] })).toBe(0)
  })
})

describe('maxTrickHeight', () => {
  it('reaches the highest throw, but never asks for fewer chips than the plain digits', () => {
    expect(maxTrickHeight(rows)).toBe(MIN_FILTER_HEIGHT)
    expect(maxTrickHeight([...rows, trick('f', { siteswap: 'b97531' })])).toBe(11)
  })
})
