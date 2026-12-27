import { simInputFromLadder, type LadderInput, type SimInput } from '@gojuggle/animator-core'
import { callGo } from '@gojuggle/siteswap-core'

interface PatternInfo {
  valid: boolean
  error?: string
  flags: { Passing: boolean }
}

/**
 * Reads a siteswap notation string into the `SimInput` @gojuggle/animator-core's
 * `buildSim` takes, via the Go siteswap engine (@gojuggle/siteswap-core)
 * rather than a second TS parser: parsing, validation, the site orbits and
 * the full period are Go's alone. The animator supports solo patterns,
 * vanilla, sync and multiplex; the engine's flag rejects passing up front,
 * with the reason, rather than silently dropping a juggler. With `entry`,
 * an excited pattern comes with the throws that lead into it.
 */
export async function parsePatternForAnimator(pattern: string, entry = false): Promise<SimInput> {
  const info = await callGo<PatternInfo>((api) => api.info(pattern))
  if (!info.valid) throw new Error(info.error || `invalid pattern: ${pattern}`)
  if (info.flags.Passing) throw new Error('the animator only supports solo patterns for now')
  const ladder = await callGo<LadderInput>((api) => api.ladder(pattern, 'full', '0'))
  return simInputFromLadder(ladder, entry)
}
