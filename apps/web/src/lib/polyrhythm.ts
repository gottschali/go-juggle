/**
 * The rhythms the generator and the transformations offer: the faster
 * hand's throws to the slower's, in a cycle (ADR 0006).
 */
export const RHYTHMS = ['2:1', '3:1', '3:2', '4:1', '4:3', '5:2', '5:3', '5:4']

const SUPERSCRIPT = '⁰¹²³⁴⁵⁶⁷⁸⁹'
const SUBSCRIPT = '₀₁₂₃₄₅₆₇₈₉'
const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b))

/**
 * A number of grid beats in the pattern's beats, as the notation writes a
 * value: 8 grid beats of unit 3 are 2²⁄₃, 6 are 2. A pattern with no unit
 * (or unit 1) counts in whole beats already.
 */
export function formatBeats(gridBeats: number, unit = 1): string {
  const whole = Math.floor(gridBeats / unit)
  const rest = gridBeats - whole * unit
  if (rest === 0) return String(whole)
  const g = gcd(rest, unit)
  const digits = (n: number, set: string) => [...String(n)].map((d) => set[Number(d)]).join('')
  return `${whole === 0 ? '' : whole}${digits(rest / g, SUPERSCRIPT)}⁄${digits(unit / g, SUBSCRIPT)}`
}
