import type { ChoreoEvent, EventChoreo, SimThrow } from '@gojuggle/animator-core'
import { describe, expect, it } from 'vitest'
import { mirrorHandOnto, mirrorShift, symmetryOf, withMirror } from './choreoEditing'

const th = (beat: number, hand: number, height: number, to: number, index = 0): SimThrow => ({
  beat,
  hand,
  index,
  height,
  to,
  prop: 0,
  orbit: 0,
})

// (4,2x)(2x,4): the left does on each beat what the right does on the other
const box = [th(0, 0, 4, 0), th(0, 1, 2, 0), th(2, 0, 2, 1), th(2, 1, 4, 1)]
// 3, one event a hand over its period of 2
const cascade = [th(0, 0, 3, 1), th(1, 1, 3, 0)]

// caught 20 cm further out than thrown, on either side
const ev = (x: number): ChoreoEvent => ({
  thr: [x, 0, 100],
  cat: [x + 20 * Math.sign(x), 0, 100],
  carryVia: [],
  emptyVia: [],
})
const doc = (right: number[], left: number[]): EventChoreo => ({
  period: right.length * 2,
  events: [right.map(ev), left.map(ev)],
})

describe('copying one hand onto the other', () => {
  it('finds how far apart the two sides of a symmetric pattern are', () => {
    expect(mirrorShift(doc([7], [-7]), cascade)).toBe(0)
    expect(mirrorShift(doc([7, 8], [-7, -8]), box)).toBe(1)
  })

  it('says none where the movement has too few slots for the pattern', () => {
    expect(mirrorShift(doc([7], [-7]), box)).toBeNull()
  })

  it('fits a movement of one slot a hand to a pattern over its full period', () => {
    // 3 over its full period of 6: the right hand throws 3x three times
    const full = [0, 1, 2, 3, 4, 5].map((b) => th(b, b % 2, 3, 1 - (b % 2)))
    expect(mirrorShift(doc([7], [-7]), full)).toBe(0)
  })

  it("puts the right hand's events on the left, mirrored and shifted", () => {
    const out = mirrorHandOnto(doc([7, 8], [0, 0]), 0, 1)
    expect(out.events[1].map((e) => e.thr[0])).toEqual([-8, -7])
    expect(out.events[0].map((e) => e.thr[0])).toEqual([7, 8])
    const back = mirrorHandOnto(doc([0, 0], [-8, -7]), 1, 1)
    expect(back.events[0].map((e) => e.thr[0])).toEqual([7, 8])
  })
})

describe('editing symmetrically', () => {
  it('is on by default for a symmetric pattern moved symmetrically, off otherwise, and the user decides over that', () => {
    // the box's left slot 0 is the right's slot 1, mirrored
    expect(symmetryOf(doc([7, 8], [-8, -7]), box, null)).toEqual({
      on: true,
      shift: 1,
      symmetric: true,
    })
    expect(symmetryOf(doc([7], [-7]), box, null).on).toBe(false)
    expect(symmetryOf(doc([7, 8], [-8, -7]), box, false).on).toBe(false)
  })

  it('is off by default where the movement is one-sided, though the pattern is symmetric', () => {
    // a cascade whose right hand throws from further out than the left
    const oneSided = symmetryOf(doc([30], [-7]), cascade, null)
    expect(oneSided).toEqual({ on: false, shift: 0, symmetric: true })
    expect(symmetryOf(doc([30], [-7]), cascade, true).on).toBe(true)
    // within half a centimetre is still the same point
    expect(symmetryOf(doc([7], [-7.3]), cascade, null).on).toBe(true)
  })

  it("mirrors a change onto the other hand's same event, shift slots apart", () => {
    // the right hand's slot 1 is the left's slot 0 in the box
    const moved = doc([7, 30], [-7, -8])
    const out = withMirror(moved, { hand: 0, slot: 1, kind: 'thr', index: 0 }, true, 1)
    expect(out.events[1].map((e) => e.thr[0])).toEqual([-30, -8])
    const back = withMirror(
      doc([7, 8], [-7, -30]),
      { hand: 1, slot: 1, kind: 'thr', index: 0 },
      true,
      1,
    )
    expect(back.events[0].map((e) => e.thr[0])).toEqual([30, 8])
    expect(withMirror(moved, { hand: 0, slot: 1, kind: 'thr', index: 0 }, false, 1)).toBe(moved)
  })
})
