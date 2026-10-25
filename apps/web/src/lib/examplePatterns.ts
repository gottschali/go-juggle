import type { TrickPattern } from '../api/types'

// Example TrickPattern values for tests and stories, which need a trick's
// siteswap facts without the server that computes them.

/** A vanilla 3-ball, period-1 pattern, with what a test cares about changed. */
export const pattern = (fields: Partial<TrickPattern> = {}): TrickPattern => ({
  props: 3,
  period: 1,
  maxHeight: 3,
  heights: [3],
  multiplex: 1,
  jugglers: 1,
  isExcited: false,
  isPrime: true,
  isMultiplex: false,
  isSync: false,
  isPassing: false,
  orbits: ['3', '3', '3'],
  isScramblable: true,
  difficulty: 1,
  catchesPerPeriod: 1,
  catchesPerMinute: 160,
  composition: [],
  ...fields,
})
