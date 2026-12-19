/** The highest throw a pattern is written with in single characters ('o'). */
const MAX_FILLER = 24

/**
 * The fillers a sprung pattern's extra prop can be thrown with: the even
 * throws, crossing (x) when half of one is odd, so that each lands in the
 * hand left free. 2x adds one prop to the pattern, 4 two, 6x three.
 */
export const FILLERS: { value: string; label: string }[] = Array.from(
  { length: MAX_FILLER / 2 },
  (_, i) => {
    const height = 2 * (i + 1)
    const written = height < 10 ? String(height) : String.fromCharCode(97 + height - 10)
    return { value: String(height), label: written + (height % 4 === 2 ? 'x' : '') }
  },
)

/** A sync pattern is desprung, an async one sprung. */
export const isSprungDirection = (pattern: string): 'sprung' | 'desprung' =>
  pattern.includes('(') ? 'desprung' : 'sprung'
