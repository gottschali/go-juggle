import { describe, expect, it } from 'vitest'
import { startsOnWrongSide, swipeHeight } from './swipe'

const base = { width: 200, unit: 20, hand: 0 as const, maxHeight: 9 }
// Hand 0 throws from the right half (x > 100).
const swipe = (from: [number, number], to: [number, number], over = {}) =>
  swipeHeight({ ...base, start: { x: from[0], y: from[1] }, end: { x: to[0], y: to[1] }, ...over })

describe('swipeHeight', () => {
  it('is as high as the swipe is long', () => {
    expect(swipe([150, 300], [150, 220])).toBe(4)
    expect(swipe([150, 300], [50, 200])).toBe(5)
  })

  it('crosses to the other side on an odd throw and stays on an even one', () => {
    expect(swipe([150, 300], [50, 240])).toBe(3)
    expect(swipe([150, 300], [150, 260])).toBe(2)
    expect(swipe([150, 300], [160, 240])).toBe(2) // 3 long, but ends on the same side: nearest even
    expect(swipe([150, 300], [50, 255])).toBe(3) // 2.25 long, ends across: 3 is nearer than 1
  })

  it('takes an end in the middle of the stage as either side', () => {
    expect(swipe([150, 300], [100, 240])).toBe(3)
    expect(swipe([150, 300], [100, 260])).toBe(2) // 2 long: even, though it ends in the middle
    expect(swipe([150, 300], [115, 240])).toBe(3) // still in the middle zone
    expect(swipe([150, 300], [140, 240])).toBe(2) // own side, outside it: even only
  })

  it('may begin in the middle', () => {
    expect(swipe([100, 300], [100, 240])).toBe(3)
    expect(swipe([100, 300], [50, 240], { hand: 1 })).toBe(2)
  })

  it('takes the nearest throw of the side it ends on', () => {
    // 3.4 units long ending on the same side: 4 is nearer than 2.
    expect(swipe([150, 300], [150, 232])).toBe(4)
    // 4.4 units long ending across: 5 is nearer than 3.
    expect(swipe([150, 300], [50, 212])).toBe(5)
  })

  it('must begin on the side of the throwing hand', () => {
    expect(swipe([50, 300], [50, 240])).toBeNull()
    expect(swipe([50, 300], [150, 240], { hand: 1 })).toBe(3)
    expect(swipe([150, 300], [50, 240], { hand: 1 })).toBeNull()
  })

  it('ignores a tap and a swipe down', () => {
    expect(swipe([150, 300], [150, 297])).toBeNull()
    expect(swipe([150, 300], [150, 340])).toBeNull()
  })

  it('counts a short flick as a throw', () => {
    expect(swipe([150, 300], [50, 290])).toBe(1)
  })

  it('resolves to the nearest throw the state allows, when only those can be keyed', () => {
    // 2 is not allowed: the swipe for it lands on the allowed 4 on the even side.
    expect(swipe([150, 300], [150, 260], { valid: [1, 3, 4] })).toBe(4)
    // With only a 1 allowed, a swipe on the own side still throws it.
    expect(swipe([150, 300], [150, 260], { valid: [1] })).toBe(1)
    expect(swipe([150, 300], [100, 240], { valid: [2, 5] })).toBe(2)
  })

  it('stays within the highest throw', () => {
    expect(swipe([150, 300], [150, 0], { maxHeight: 5 })).toBe(4)
    expect(swipe([150, 300], [50, 0], { maxHeight: 5 })).toBe(5)
  })
})

describe('startsOnWrongSide', () => {
  const wrong = (from: [number, number], to: [number, number], over = {}) =>
    startsOnWrongSide({
      ...base,
      start: { x: from[0], y: from[1] },
      end: { x: to[0], y: to[1] },
      ...over,
    })

  it('is a swipe up from the side of the hand that does not throw', () => {
    expect(wrong([50, 300], [50, 240])).toBe(true)
    expect(wrong([150, 300], [150, 240])).toBe(false)
    expect(wrong([50, 300], [50, 240], { hand: 1 })).toBe(false)
  })

  it('is not a tap or the middle of the stage', () => {
    expect(wrong([50, 300], [50, 298])).toBe(false)
    expect(wrong([100, 300], [100, 240])).toBe(false)
  })
})
