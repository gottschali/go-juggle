import { describe, expect, it } from 'vitest'
import { swipeDirection } from './useSwipe'

describe('swipeDirection', () => {
  it('reads a long sideways move as a swipe', () => {
    expect(swipeDirection(-90, 10)).toBe('left')
    expect(swipeDirection(90, -10)).toBe('right')
  })

  it('ignores a short move and a scroll', () => {
    expect(swipeDirection(30, 0)).toBeNull()
    // Mostly vertical, even if it travelled sideways too.
    expect(swipeDirection(70, 60)).toBeNull()
  })
})
