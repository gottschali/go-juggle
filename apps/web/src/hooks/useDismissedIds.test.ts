import { describe, expect, it } from 'vitest'
import { parseIds, withDismissed } from './useDismissedIds'

describe('withDismissed', () => {
  it("adds to what is stored, another tab's dismissals included", () => {
    expect(withDismissed(['a', 'b'], ['a'], 'c', 50)).toEqual(['a', 'b', 'c'])
  })

  it("adds to this page's list when storage cannot be read", () => {
    expect(withDismissed(null, ['a'], 'b', 50)).toEqual(['a', 'b'])
  })

  it('moves an id dismissed again to the end, and keeps only the newest max', () => {
    expect(withDismissed(['a', 'b', 'c'], [], 'a', 50)).toEqual(['b', 'c', 'a'])
    expect(withDismissed(['a', 'b', 'c'], [], 'd', 3)).toEqual(['b', 'c', 'd'])
  })
})

describe('parseIds', () => {
  it('reads the ids, and none from a missing or malformed value', () => {
    expect(parseIds('["a", 1, "b"]')).toEqual(['a', 'b'])
    expect(parseIds(undefined)).toEqual([])
    expect(parseIds('{nope')).toEqual([])
    expect(parseIds('{"a": 1}')).toEqual([])
  })
})
