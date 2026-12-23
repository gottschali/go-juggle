// Shared vanilla siteswap notation helpers: converting between throw heights
// and their character representation. No React/DOM dependencies.

/** The highest throw written as one character, o; p is the pass modifier (ADR 0007). */
export const MAX_THROW_CHAR = 24

/**
 * Render a throw height as siteswap notation: 0-9, then a to o for 10 to 24,
 * and digits above that (25), which take commas between throws (formatThrows).
 */
export function throwToChar(value: number): string {
  if (!Number.isFinite(value) || value < 0) return ''
  if (value < 10 || value > MAX_THROW_CHAR) return String(value)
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
 * A bare single throw (e.g. "3") is a period-1 pattern with only one site,
 * so there is nothing to swap. Expand it to a period-N pattern of N identical
 * throws instead ("333"), giving N sites.
 */
export function expandBareThrow(pattern: string): string {
  const throws = parseVanillaThrows(pattern)
  return throws?.length === 1 && throws[0] > 1 ? pattern.repeat(throws[0]) : pattern
}

/**
 * The pairs of throws of a solo sync notation, written as the state graph
 * labels its edges: lowercase, without spaces, and an asterisk's mirrored
 * half spelled out, so (4,2X)* is (4,2x) then (2x,4). Returns null for
 * anything but sync pairs.
 */
export function parseSyncBeats(notation: string): string[] | null {
  const match = /^((?:\([^(),]*,[^(),]*\))+)(\*?)$/.exec(notation.replace(/\s+/g, '').toLowerCase())
  if (!match) return null
  const pairs = match[1].match(/\([^()]*\)/g) ?? []
  if (!match[2]) return pairs
  const mirrored = pairs.map((pair) => {
    const [left, right] = pair.slice(1, -1).split(',')
    return `(${right},${left})`
  })
  return [...pairs, ...mirrored]
}

/**
 * The beats of a solo async notation with multiplex throws, each beat's
 * heights: [43]14 is [[4, 3], [1], [4]]. Returns null for anything else
 * (sync, passing, throws above z).
 */
export function parseMultiplexBeats(notation: string): number[][] | null {
  const trimmed = notation.replace(/\s+/g, '').toLowerCase()
  if (!/^(?:[0-9a-z]|\[[0-9a-z]+\])+$/.test(trimmed)) return null
  const beats = trimmed.match(/\[[0-9a-z]+\]|[0-9a-z]/g) ?? []
  return beats.map((beat) => [...beat.replace(/[[\]]/g, '')].map((c) => parseInt(c, 36)))
}

/**
 * The heights a state graph edge label throws, in any order: "[43]" is 4 and
 * 3, "5" is 5, and a sync pair like "(4x,[32])" is 4, 3 and 2.
 */
export function labelHeights(label: string): number[] | null {
  const pair = /^\(([^()]*),([^()]*)\)$/.exec(label.replace(/\s+/g, '').toLowerCase())
  if (pair) {
    // x only marks a throw as crossing; it is never a height of its own.
    const heights = parseMultiplexBeats(
      `${pair[1]}${pair[2]}`.replace(/x/g, '').replace(/[[\]]/g, ''),
    )
    return heights?.flat() ?? null
  }
  const heights = parseMultiplexBeats(label)
  return heights?.length === 1 ? heights[0] : null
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

/**
 * Concatenate throws into a siteswap string ("531", "97531", "b97531"), with
 * commas once a throw is higher than o ("25,1,3").
 */
export function formatThrows(throws?: ThrowValue[]): string {
  if (!throws?.length) return ''
  const height = (v: ThrowValue) => (typeof v === 'object' ? v?.height : v)
  const long = throws.some((v) => {
    const h = height(v)
    return typeof h === 'number' && h > MAX_THROW_CHAR
  })
  return throws.map(formatThrowValue).join(long ? ',' : '')
}

/**
 * Whether a and b are the same pattern, written from possibly different
 * starting throws (531 and 315). Notation is compared as text, ignoring
 * spaces and case, so it is exact for vanilla, multiplex and sync
 * notation alike, short of the rotations sync notation allows.
 */
export function isSameSiteswap(a: string, b: string): boolean {
  const clean = (s: string) => s.replace(/\s+/g, '').toLowerCase()
  const x = clean(a)
  const y = clean(b)
  return x.length > 0 && x.length === y.length && (x + x).includes(y)
}

/**
 * Whether a search string appears in notation read as a cycle: 1663, 316
 * and 16 all find 6631, since a pattern can be written starting from any
 * of its throws. Only for bracket-free vanilla notation, where every
 * rotation is a shift of the characters; anything else never matches.
 */
export function matchesRotation(notation: string, search: string): boolean {
  const clean = (s: string) => s.replace(/\s+/g, '').toLowerCase()
  const haystack = clean(notation)
  const needle = clean(search)
  if (needle.length === 0 || needle.length > haystack.length) return false
  if (!/^[0-9a-z]+$/.test(haystack) || !/^[0-9a-z]+$/.test(needle)) return false
  return (haystack + haystack).includes(needle)
}

/**
 * Pasted juggler rows on one line: a text field drops line breaks, which
 * would join the rows, so they become `|`, which separates them too
 * (ADR 0013). `3B 3 3\n3A 3 3` is `3B 3 3 | 3A 3 3`. Text of one line,
 * and text in another notation's brackets, wrapped as `<3p33|\n3p33>`, is
 * returned as it is, for the field to join as it does.
 */
export function rowsOnOneLine(text: string): string {
  if (!/[\r\n]/.test(text) || /[<({[]/.test(text)) return text
  return text
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join(' | ')
}
