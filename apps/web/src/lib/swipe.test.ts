import { describe, expect, it } from 'vitest'
import { isDragging, swipeAction, SWIPE_MIN_PX } from './swipe'

describe('swipeAction', () => {
  const width = 343

  it('moves on when the card is dragged left, back when right', () => {
    expect(swipeAction(-120, 10, width)).toBe('next')
    expect(swipeAction(120, -10, width)).toBe('previous')
  })

  it('saves when the card is dragged up', () => {
    expect(swipeAction(20, -150, width)).toBe('save')
  })

  it('does nothing for a drag shorter than a quarter of the card', () => {
    expect(swipeAction(-80, 0, width)).toBeNull()
    expect(swipeAction(0, -80, width)).toBeNull()
  })

  it('never saves on a downward drag', () => {
    expect(swipeAction(0, 200, width)).toBeNull()
  })

  it('takes the main direction of a diagonal drag', () => {
    expect(swipeAction(-150, -120, width)).toBe('next')
    expect(swipeAction(-120, -150, width)).toBe('save')
  })

  it('needs at least the minimum distance on a narrow card', () => {
    expect(swipeAction(-(SWIPE_MIN_PX - 1), 0, 100)).toBeNull()
    expect(swipeAction(-(SWIPE_MIN_PX + 1), 0, 100)).toBe('next')
  })
})

describe('isDragging', () => {
  it('leaves a small wobble a tap', () => {
    expect(isDragging(3, 4)).toBe(false)
    expect(isDragging(6, 6)).toBe(true)
  })
})
