// Shared vanilla siteswap notation helpers: converting between throw heights
// and their character representation. No React/DOM dependencies.

/** Render a throw height as a siteswap character (0-9, then a, b, … for ≥10). */
export function throwToChar(value: number): string {
  if (!Number.isFinite(value) || value < 0) return ''
  if (value < 10) return String(value)
  return String.fromCharCode('a'.charCodeAt(0) + value - 10)
}

/**
 * Parses strict vanilla notation (digits 0-9, letters a-z for heights >= 10).
 * Returns null for anything else, including multiplex/sync brackets.
 */
export function parseVanillaThrows(notation: string): number[] | null {
  const trimmed = notation.trim().toLowerCase()
  if (trimmed.length === 0) return null
  const result: number[] = []
  for (const c of trimmed) {
    if (!/[0-9a-z]/.test(c)) return null
    result.push(parseInt(c, 36))
  }
  return result
}

/**
 * A throw value as it may appear in API responses: a plain height number,
 * a pre-formatted string, or a structured object carrying the height.
 */
export type ThrowValue = number | string | { height?: number }

/** Convert a single ThrowValue to its siteswap character representation. */
export function formatThrowValue(value: ThrowValue): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number' && Number.isFinite(value)) return throwToChar(value)
  if (typeof value === 'object' && value && typeof value.height === 'number') {
    return formatThrowValue(value.height)
  }
  return ''
}

/** Concatenate throws into a siteswap string ("531", "97531", "b97531"). */
export function formatThrows(throws?: ThrowValue[]): string {
  if (!throws?.length) return ''
  return throws.map(formatThrowValue).join('')
}
