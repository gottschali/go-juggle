import type { SimInput } from '@gojuggle/animator-core'

// The patterns the preset tests animate, as the siteswap engine's ladder
// reads them (siteswap-cli's `ladder`): the full period and, per throw, its
// height and site orbit. Parsing and orbits live only in Go, see
// packages/README.md; animator-react's parsePatternForAnimator makes the
// same input from the engine at run time.
const input = (fullPeriod: number, throws: [height: number, orbit: number][]): SimInput => ({
  period: throws.length,
  fullPeriod,
  throws: throws.flatMap(([height, orbit], beat) =>
    height === 0 ? [] : [{ beat, height, orbit }],
  ),
})

export const PATTERNS: Record<string, SimInput> = {
  '3': input(6, [[3, 0]]),
  '42': input(4, [
    [4, 0],
    [2, 1],
  ]),
  '441': input(18, [
    [4, 0],
    [4, 0],
    [1, 0],
  ]),
  '531': input(6, [
    [5, 0],
    [3, 1],
    [1, 0],
  ]),
  '51': input(6, [
    [5, 0],
    [1, 0],
  ]),
  '504': input(18, [
    [5, 0],
    [0, 0],
    [4, 0],
  ]),
  '97531': input(10, [
    [9, 0],
    [7, 1],
    [5, 2],
    [3, 1],
    [1, 0],
  ]),
  b97531: input(12, [
    [11, 0],
    [9, 1],
    [7, 2],
    [5, 2],
    [3, 1],
    [1, 0],
  ]),
}
