import { queryOptions } from '@tanstack/react-query'
import { callGo } from '@gojuggle/siteswap-core'

/**
 * Client-side siteswap parsing for the trainer reel. Wraps the Go WASM build
 * of pkg/siteswap (ParseTokens) so the rest of the app depends on a small,
 * stable shape rather than the library's internals. Handles vanilla,
 * multiplex, sync and passing patterns.
 */

export interface BeatToken {
  /** Display string for this beat, e.g. "5", "[43]", "(4,4)", "" for a rest. */
  text: string
  /** Numeric throw heights thrown on this beat (drives the metronome). */
  heights: number[]
  /** True for the implicit empty beat that sync patterns insert. */
  isRest: boolean
}

export interface JugglerTokens {
  tokens: BeatToken[]
}

export interface ParsedPattern {
  valid: boolean
  error?: string
  /** Shared global period across all jugglers. */
  period: number
  /** One entry per juggler: length 1 for solo, N for passing. */
  jugglers: JugglerTokens[]
}

const invalid = (error: string): ParsedPattern => ({
  valid: false,
  error,
  period: 0,
  jugglers: [],
})

export async function parsePattern(notation: string): Promise<ParsedPattern> {
  const trimmed = notation.trim()
  if (!trimmed) {
    return invalid('Enter a siteswap pattern')
  }
  try {
    return await callGo<ParsedPattern>((api) => api.parsePattern(trimmed))
  } catch (err) {
    return invalid(err instanceof Error ? err.message : 'Invalid siteswap')
  }
}

/**
 * Maps a throw height to a metronome pitch (Hz): higher throws sound higher,
 * each height a distinct pitch. Height 0 (a rest) is silent.
 */
export function heightToFrequency(height: number): number {
  if (height <= 0) {
    return 0
  }
  // Chromatic steps anchored so a "3" sounds at A3 (220 Hz).
  return 220 * Math.pow(2, (height - 3) / 12)
}

export const beatQueries = {
  /** A pattern broken into per-juggler beats, parsed in the WASM module. */
  parsed: (pattern: string) =>
    queryOptions({ queryKey: ['parsed-pattern', pattern], queryFn: () => parsePattern(pattern) }),
}
