import type { SimInput } from './types'

// The patterns the core tests animate, as the siteswap engine's ladder
// reads them over a full period (siteswap-cli's ladder, --repeat full): per
// throw its beat, hand, index in the hand, height, landing hand, prop and
// site orbit. Parsing and orbits live only in Go, see packages/README.md;
// animator-react's parsePatternForAnimator makes the same input from the
// engine at run time.
type Row = [
  beat: number,
  hand: number,
  index: number,
  height: number,
  to: number,
  prop: number,
  orbit: number,
]

const input = (period: number, fullPeriod: number, rows: Row[]): SimInput => ({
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
