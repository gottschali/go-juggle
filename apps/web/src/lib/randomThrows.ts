import { isValidVanilla } from './siteswapExplorer'

/** How many throws randomThrows rolls, at least and at most. */
const RANDOM_LENGTHS = [3, 7] as const

/**
 * Throws to try, for a reader who would rather not think some up: 3 to 7
 * digits whose average is whole, so an order of them juggles, and not
 * already in one, so there is something to rearrange.
 */
export function randomThrows(random: () => number = Math.random): string {
  const [min, max] = RANDOM_LENGTHS
  const digit = () => Math.floor(random() * 10)
  for (;;) {
    const n = min + Math.floor(random() * (max - min + 1))
    const throws = Array.from({ length: n - 1 }, digit)
    // The last throw makes the sum a multiple of n: a digit always can,
    // n being at most 10. Of the ones that do, any.
    const missing = (n - (throws.reduce((a, b) => a + b, 0) % n)) % n
    const fits = Array.from({ length: 10 }, (_, d) => d).filter((d) => d % n === missing)
    throws.splice(Math.floor(random() * n), 0, fits[Math.floor(random() * fits.length)])
    if (!isValidVanilla(throws)) return throws.join('')
  }
}
