import { describe, expect, it } from 'vitest'
import type { Ladder } from '../api/types'
import { jugglerName, jugglerSheets } from './jugglerSheets'

const flight = (beat: number, hand: number, height: number, to: number) => ({
  beat,
  hand,
  height,
  to,
  prop: 0,
  orbit: 0,
})

// <4p3|34p>, one span, as the Go engine draws it: two jugglers throwing
// together, hands 0 and 1 A's right and left, 2 and 3 B's.
const ladder = {
  notation: '<4p3|34p>',
  jugglers: 2,
  props: 7,
  orbits: 1,
  period: 2,
  step: 1,
  span: 2,
  full_period: 14,
  beats: 2,
  throws: [flight(0, 0, 4, 2), flight(0, 2, 3, 3), flight(1, 1, 3, 0), flight(1, 3, 4, 1)],
  incoming: [
    flight(-4, 0, 4, 2),
    flight(-3, 1, 3, 0),
    flight(-3, 3, 4, 1),
    flight(-2, 0, 4, 2),
    flight(-2, 2, 3, 3),
    flight(-1, 1, 3, 0),
    flight(-1, 3, 4, 1),
  ],
} satisfies Ladder

describe('jugglerSheets', () => {
  const [a, b] = jugglerSheets(ladder)

  it('starts each hand with the props landing in it before it throws', () => {
    expect(a.start).toEqual([2, 2])
    expect(b.start).toEqual([2, 1])
  })

  it("lists each juggler's throws in time order", () => {
    expect(a.throws).toEqual([
      {
        beat: 0,
        hand: 'R',
        height: 4,
        pass: true,
        catcher: 1,
        catchHand: 'R',
        straight: false,
        lands: 4,
      },
      {
        beat: 1,
        hand: 'L',
        height: 3,
        pass: false,
        catcher: 0,
        catchHand: 'R',
        straight: undefined,
        lands: 4,
      },
    ])
    expect(b.throws.map((t) => [t.hand, t.height, t.pass])).toEqual([
      ['R', 3, false],
      ['L', 4, true],
    ])
  })

  it('calls a pass to the partner’s same hand crossed', () => {
    expect(b.throws[1]).toMatchObject({ hand: 'L', catchHand: 'L', straight: false })
  })
})

describe('jugglerName', () => {
  it('names jugglers by letter', () => {
    expect([0, 1, 2].map(jugglerName)).toEqual(['A', 'B', 'C'])
  })
})
