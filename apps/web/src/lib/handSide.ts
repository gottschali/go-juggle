import { parseVanillaThrows } from './siteswapNotation'

export type HandSide = 'left' | 'right'
export type HandRequirement = HandSide | 'both'

/**
 * Whether a pattern can be juggled two ways round, so a log or goal may
 * say which hand: an asynchronous pattern whose shortest period is even,
 * like 7441, throws each throw from the same hand every time, and its
 * mirror image starts with the other one. An odd period (531) swaps hands
 * every cycle, so both sides come up anyway. Only vanilla notation is
 * recognised; null and undefined (a trick without a siteswap) are not
 * one-sided.
 */
export function isOneSided(notation: string | null | undefined): boolean {
  if (!notation) return false
  const throws = parseVanillaThrows(notation)
  if (!throws || throws.length === 0) return false
  return minimalPeriod(throws) % 2 === 0
}

/** The length of the shortest block the throws repeat (4 for 7441, 1 for 3333). */
function minimalPeriod(throws: number[]): number {
  const n = throws.length
  for (let p = 1; p < n; p++) {
    if (n % p === 0 && throws.every((t, i) => t === throws[i % p])) return p
  }
  return n
}

/** "left" as "Left", for labels. */
export const sideLabel = (side: HandRequirement) =>
  side === 'both' ? 'Both hands' : side === 'left' ? 'Left' : 'Right'
