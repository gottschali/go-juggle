import { callGo } from '@gojuggle/siteswap-core'

interface BeatToken {
  text: string
  heights: number[]
  isRest: boolean
}
interface JugglerTokens {
  tokens: BeatToken[]
}
interface ParsedPattern {
  valid: boolean
  error?: string
  period: number
  jugglers: JugglerTokens[]
}

/**
 * Parses a siteswap notation string into the flat per-beat throw-height
 * array @gojuggle/animator-core's `buildSim` expects, via the real Go
 * siteswap engine (@gojuggle/siteswap-core) rather than a second TS parser --
 * see docs/ANIMATOR_WORKPLAN.md's M2 note on why parsing/validation only
 * ever happens in Go. The animator only supports solo, one-throw-per-beat
 * (vanilla) patterns today; multiplex/passing notation is rejected here
 * rather than silently dropping throws (multiplex *typing* is M4 work).
 */
export async function parsePatternForAnimator(pattern: string): Promise<number[]> {
  const parsed = await callGo<ParsedPattern>((api) => api.parsePattern(pattern))
  if (!parsed.valid) throw new Error(parsed.error || `invalid pattern: ${pattern}`)
  if (parsed.jugglers.length !== 1) {
    throw new Error('the animator only supports solo patterns for now')
  }
  const tokens = parsed.jugglers[0].tokens
  return tokens.map((tok) => {
    if (tok.heights.length > 1) {
      throw new Error('the animator does not support multiplex patterns yet')
    }
    return tok.heights[0] ?? 0
  })
}
