import type { SimInput } from './types'

// The patterns the core tests animate, as the siteswap engine's ladder
// reads them over a full period (siteswap-cli's ladder, --repeat full): per
// throw its beat, hand, index in the hand, height, landing hand, prop and
// site orbit. Parsing and orbits live only in Go, see packages/README.md;
// animator-react's parsePatternForAnimator makes the same input from the
// engine at run time.
export type Row = [
  beat: number,
  hand: number,
  index: number,
  height: number,
  to: number,
  prop: number,
  orbit: number,
]

export const input = (period: number, fullPeriod: number, rows: Row[]): SimInput => ({
  period,
  fullPeriod,
  throws: rows.map(([beat, hand, index, height, to, prop, orbit]) => ({
    beat,
    hand,
    index,
    height,
    to,
    prop,
    orbit,
  })),
})

export const CASCADE_3 = input(1, 6, [
  [0, 0, 0, 3, 1, 0, 0],
  [1, 1, 0, 3, 0, 1, 0],
  [2, 0, 0, 3, 1, 2, 0],
  [3, 1, 0, 3, 0, 0, 0],
  [4, 0, 0, 3, 1, 1, 0],
  [5, 1, 0, 3, 0, 2, 0],
])
export const ONE = input(1, 2, [
  [0, 0, 0, 1, 1, 0, 0],
  [1, 1, 0, 1, 0, 0, 0],
])
export const P531 = input(3, 6, [
  [0, 0, 0, 5, 1, 0, 0],
  [1, 1, 0, 3, 0, 1, 1],
  [2, 0, 0, 1, 1, 2, 0],
  [3, 1, 0, 5, 0, 2, 0],
  [4, 0, 0, 3, 1, 1, 1],
  [5, 1, 0, 1, 0, 0, 0],
])
// [34]1: the right hand throws a 3 and a 4 together, the left a 1.
export const MULTIPLEX_34_1 = input(2, 4, [
  [0, 0, 0, 3, 1, 0, 0],
  [0, 0, 1, 4, 0, 1, 1],
  [1, 1, 0, 1, 0, 2, 0],
  [2, 0, 0, 3, 1, 2, 0],
  [2, 0, 1, 4, 0, 3, 1],
  [3, 1, 0, 1, 0, 0, 0],
])

// (4x,4x)(4,0), the Rainbow Arches: two crossing throws at once whose
// flights meet in the middle, then a column.
export const CROSSING_4X = input(4, 8, [
  [0, 0, 0, 4, 1, 0, 0],
  [0, 1, 0, 4, 0, 1, 0],
  [2, 0, 0, 4, 0, 2, 1],
  [4, 0, 0, 4, 1, 1, 0],
  [4, 1, 0, 4, 0, 0, 0],
  [6, 0, 0, 4, 0, 2, 1],
])

// [32], the five ball split multiplex cascade: each hand throws a 3 across
// and a 2 back to itself together.
export const SPLIT_32 = input(1, 6, [
  [0, 0, 0, 3, 1, 0, 0],
  [0, 0, 1, 2, 0, 1, 1],
  [1, 1, 0, 3, 0, 2, 0],
  [1, 1, 1, 2, 1, 3, 1],
  [2, 0, 0, 3, 1, 4, 0],
  [2, 0, 1, 2, 0, 1, 1],
  [3, 1, 0, 3, 0, 0, 0],
  [3, 1, 1, 2, 1, 3, 1],
  [4, 0, 0, 3, 1, 2, 0],
  [4, 0, 1, 2, 0, 1, 1],
  [5, 1, 0, 3, 0, 4, 0],
  [5, 1, 1, 2, 1, 3, 1],
])

// (4,2)(2x,[4x4])*, Lisa: a multiplex of two 4s, one crossing, the other
// back to its own hand. Here the one back to its own hand comes first in
// the multiplex, so their heights and order say nothing of where each goes.
export const LISA = input(8, 24, [
  [0, 0, 0, 4, 0, 0, 0],
  [0, 1, 0, 2, 1, 1, 0],
  [2, 0, 0, 2, 1, 2, 0],
  [2, 1, 1, 4, 0, 3, 1],
  [2, 1, 0, 4, 1, 1, 0],
  [4, 0, 0, 2, 0, 0, 0],
  [4, 1, 0, 4, 1, 2, 0],
  [6, 0, 1, 4, 1, 3, 1],
  [6, 0, 0, 4, 0, 0, 0],
  [6, 1, 0, 2, 0, 1, 0],
  [8, 0, 0, 4, 0, 1, 0],
  [8, 1, 0, 2, 1, 2, 0],
  [10, 0, 0, 2, 1, 0, 0],
  [10, 1, 1, 4, 0, 3, 1],
  [10, 1, 0, 4, 1, 2, 0],
  [12, 0, 0, 2, 0, 1, 0],
  [12, 1, 0, 4, 1, 0, 0],
  [14, 0, 1, 4, 1, 3, 1],
  [14, 0, 0, 4, 0, 1, 0],
  [14, 1, 0, 2, 0, 2, 0],
  [16, 0, 0, 4, 0, 2, 0],
  [16, 1, 0, 2, 1, 0, 0],
  [18, 0, 0, 2, 1, 1, 0],
  [18, 1, 1, 4, 0, 3, 1],
  [18, 1, 0, 4, 1, 0, 0],
  [20, 0, 0, 2, 0, 2, 0],
  [20, 1, 0, 4, 1, 1, 0],
  [22, 0, 1, 4, 1, 3, 1],
  [22, 0, 0, 4, 0, 2, 0],
  [22, 1, 0, 2, 0, 0, 0],
])

// The 4 ball 4:3 fountain, ({4,4,4,4},{5¹⁄₃,5¹⁄₃,5¹⁄₃}): a polyrhythm, on a
// grid of 3 beats to one of the pattern's (unit), the right hand throwing 4s
// (12) every 6 grid beats and the left 5¹⁄₃s (16) every 8.
export const FOUNTAIN_4_3: SimInput = {
  ...input(24, 48, [
    [0, 0, 0, 12, 0, 0, 0],
    [0, 1, 0, 16, 1, 1, 1],
    [6, 0, 0, 12, 0, 2, 2],
    [8, 1, 0, 16, 1, 3, 1],
    [12, 0, 0, 12, 0, 0, 0],
    [16, 1, 0, 16, 1, 1, 1],
    [18, 0, 0, 12, 0, 2, 2],
    [24, 0, 0, 12, 0, 0, 0],
    [24, 1, 0, 16, 1, 3, 1],
    [30, 0, 0, 12, 0, 2, 2],
    [32, 1, 0, 16, 1, 1, 1],
    [36, 0, 0, 12, 0, 0, 0],
    [40, 1, 0, 16, 1, 3, 1],
    [42, 0, 0, 12, 0, 2, 2],
  ]),
  unit: 3,
}
