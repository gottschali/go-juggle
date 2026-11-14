import { describe, expect, it } from 'vitest'
import { assign } from '../src/hungarian'

describe('assign', () => {
  it('takes the cheapest assignment overall, not row by row', () => {
    expect(
      assign([
        [1, 2],
        [1, 100],
      ]),
    ).toEqual([1, 0])
  })

  it('leaves the worst rows over when there are more rows than columns', () => {
    expect(assign([[5], [1], [3]])).toEqual([-1, 0, -1])
  })

  it('leaves columns over when there are more columns than rows', () => {
    expect(assign([[4, 1, 3]])).toEqual([1])
  })

  it('handles empty input', () => {
    expect(assign([])).toEqual([])
    expect(assign([[], []])).toEqual([-1, -1])
  })
})
