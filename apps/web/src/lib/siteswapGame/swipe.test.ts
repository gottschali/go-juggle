import { describe, expect, it } from 'vitest'
import { heightToY, startsOnWrongSide, swipeHeight, yToHeight } from './swipe'

// A 200 by 200 stage with throws up to 9: one band of 20 px per height, the
// hands at y = 184, so a throw of height h ends at y = 184 - 20h.
const base = { width: 200, height: 200, hand: 0 as const, maxHeight: 9 }
const at = (h: number) => 184 - 20 * h
// Hand 0 throws from the right half (x > 100); swipes start near the hands.
const swipe = (fromX: number, to: [number, number], over = {}) =>
  swipeHeight({ ...base, start: { x: fromX, y: 195 }, end: { x: to[0], y: to[1] }, ...over })

describe('heightToY and yToHeight', () => {
  it('place a height on the stage and read it back', () => {
    expect(heightToY(4, 9) * 200).toBeCloseTo(at(4))
    expect(yToHeight(at(4), 200, 9)).toBeCloseTo(4)
  })
})

describe('swipeHeight', () => {
  it('is as high as the point the swipe ends at, above the hands', () => {
    expect(swipe(150, [150, at(4)])).toBe(4)
    expect(swipe(150, [50, at(5)])).toBe(5)
  })

  it('reads the end on the scale, not the length: a swipe from higher up ends at the same throw', () => {
    const fromHigh = { start: { x: 150, y: at(2) } }
    expect(swipe(150, [150, at(4)], fromHigh)).toBe(4)
  })

  it('crosses to the other side on an odd throw and stays on an even one', () => {
    expect(swipe(150, [50, at(3)])).toBe(3)
    expect(swipe(150, [150, at(2)])).toBe(2)
    expect(swipe(150, [160, at(2.9)])).toBe(2) // ends near 3 on the same side: the nearest even
    expect(swipe(150, [50, at(2.25)])).toBe(3) // ends across: 3 is nearer than 1
  })

  it('takes an end in the middle of the stage as either side', () => {
    expect(swipe(150, [100, at(3)])).toBe(3)
    expect(swipe(150, [100, at(2)])).toBe(2)
    expect(swipe(150, [115, at(3)])).toBe(3) // still in the middle zone
    expect(swipe(150, [140, at(2.9)])).toBe(2) // own side, outside it: even only
  })

  it('may begin in the middle', () => {
    expect(swipe(100, [100, at(3)])).toBe(3)
    expect(swipe(100, [50, at(2)], { hand: 1 })).toBe(2)
  })

  it('must begin on the side of the throwing hand', () => {
    expect(swipe(50, [50, at(3)])).toBeNull()
    expect(swipe(50, [150, at(3)], { hand: 1 })).toBe(3)
    expect(swipe(150, [50, at(3)], { hand: 1 })).toBeNull()
  })

  it('ignores a tap and a swipe down', () => {
    expect(swipe(150, [150, 193])).toBeNull()
    expect(swipe(150, [150, 199])).toBeNull()
  })

  it('counts a short flick from the hands as a 1', () => {
    expect(swipe(150, [50, at(0.8)])).toBe(1)
  })

  it('resolves to the nearest throw the state allows, when only those can be keyed', () => {
    // 2 is not allowed: the swipe for it lands on the allowed 4 on the even side.
    expect(swipe(150, [150, at(2)], { valid: [1, 3, 4] })).toBe(4)
    // With only a 1 allowed, a swipe on the own side still throws it.
    expect(swipe(150, [150, at(2)], { valid: [1] })).toBe(1)
    expect(swipe(150, [100, at(3)], { valid: [2, 5] })).toBe(2)
  })

  it('stays within the highest throw', () => {
    expect(swipe(150, [150, 0], { maxHeight: 5 })).toBe(4)
    expect(swipe(150, [50, 0], { maxHeight: 5 })).toBe(5)
  })

  describe('near the throw due', () => {
    it('takes a swipe within a height of it for it, on either side', () => {
      expect(swipe(150, [150, at(4)], { due: 5 })).toBe(5) // a 4 on the own side
      expect(swipe(150, [150, at(6)], { due: 5 })).toBe(5)
      expect(swipe(150, [50, at(6.4)], { due: 5 })).toBe(5) // the top of the 6 band
    })

    it('reads a swipe further off as it is', () => {
      expect(swipe(150, [50, at(7)], { due: 5 })).toBe(7)
      expect(swipe(150, [150, at(2)], { due: 5 })).toBe(2)
    })

    it('still needs a swipe from the throwing hand', () => {
      expect(swipe(50, [150, at(5)], { due: 5 })).toBeNull()
    })

    it('does not apply to a 0, which is no swipe at all', () => {
      expect(swipe(150, [50, at(1)], { due: 0 })).toBe(1)
    })
  })
})

describe('startsOnWrongSide', () => {
  const wrong = (fromX: number, to: [number, number], over = {}) =>
    startsOnWrongSide({
      ...base,
      start: { x: fromX, y: 195 },
      end: { x: to[0], y: to[1] },
      ...over,
    })

  it('is a swipe up from the side of the hand that does not throw', () => {
    expect(wrong(50, [50, at(3)])).toBe(true)
    expect(wrong(150, [150, at(3)])).toBe(false)
    expect(wrong(50, [50, at(3)], { hand: 1 })).toBe(false)
  })

  it('is not a tap or the middle of the stage', () => {
    expect(wrong(50, [50, 193])).toBe(false)
    expect(wrong(100, [100, at(3)])).toBe(false)
  })
})
