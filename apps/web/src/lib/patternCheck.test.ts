import { describe, expect, it } from 'vitest'
import { checkPattern } from './patternCheck'

describe('checkPattern', () => {
  it('finds a 531 clip that starts in the middle of the pattern', () => {
    const check = checkPattern([3, 1, 5, 3, 1, 5, 3], 10, [5, 3, 1])
    expect(check.matched).toBe(check.compared)
    expect(check.mismatches).toEqual([])
    expect(check.balls).toBe(3)
  })

  it('lists the beats where the tracker read another value', () => {
    const check = checkPattern([5, 3, 1, 5, 4, 1], 0, [5, 3, 1])
    expect(check.rotation).toBe(0)
    expect(check.mismatches).toEqual([{ beat: 4, expected: 3, seen: 4 }])
  })

  it('counts a throw that flies and was not seen as missed, a 1 or a 2 not', () => {
    const check = checkPattern([5, 0, 0, 5, 0, 0], 0, [5, 3, 1])
    expect(check.missed).toBe(2)
    expect(check.mismatches.map((m) => m.beat)).toEqual([1, 4])
  })
})
