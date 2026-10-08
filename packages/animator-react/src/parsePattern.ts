import { callGo } from '@gojuggle/siteswap-core'

interface PatternInfo {
  valid: boolean
  error?: string
  flags: { Multiplex: boolean; Sync: boolean; Passing: boolean }
}
interface ParsedPattern {
  valid: boolean
  error?: string
  jugglers: { tokens: { heights: number[] }[] }[]
}

/**
 * Parses a siteswap notation string into the flat per-beat throw-height
 * array @gojuggle/animator-core's `buildSim` expects, via the Go siteswap
 * engine (@gojuggle/siteswap-core) rather than a second TS parser: parsing
 * and validation happen only in Go. The animator supports solo,
 * asynchronous, one-throw-per-beat (vanilla) patterns so far; the engine's
 * flags reject the others up front, with the reason, rather than silently
 * dropping throws.
 */
export async function parsePatternForAnimator(pattern: string): Promise<number[]> {
  const info = await callGo<PatternInfo>((api) => api.info(pattern))
  if (!info.valid) throw new Error(info.error || `invalid pattern: ${pattern}`)
  if (info.flags.Passing) throw new Error('the animator only supports solo patterns for now')
  if (info.flags.Sync) throw new Error('the animator does not support synchronous patterns yet')
  if (info.flags.Multiplex) throw new Error('the animator does not support multiplex patterns yet')
  const parsed = await callGo<ParsedPattern>((api) => api.parsePattern(pattern))
  return parsed.jugglers[0].tokens.map((tok) => tok.heights[0] ?? 0)
}
