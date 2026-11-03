import type { SimInput } from './types'

// Patterns for the core tests, as the siteswap engine's ladder reads them
// (animator-presets' testPatterns.ts has the wider set): 3, 1 and 531.
export const CASCADE_3: SimInput = {
  period: 1,
  fullPeriod: 6,
  throws: [{ beat: 0, height: 3, orbit: 0 }],
}
export const ONE: SimInput = {
  period: 1,
  fullPeriod: 2,
  throws: [{ beat: 0, height: 1, orbit: 0 }],
}
export const P531: SimInput = {
  period: 3,
  fullPeriod: 6,
  throws: [
    { beat: 0, height: 5, orbit: 0 },
    { beat: 1, height: 3, orbit: 1 },
    { beat: 2, height: 1, orbit: 0 },
  ],
}
