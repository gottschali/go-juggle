import type { SimInput, SimThrow } from '@gojuggle/animator-core'
import { callGo } from '@gojuggle/siteswap-core'

interface PatternInfo {
  valid: boolean
  error?: string
  flags: { Multiplex: boolean; Sync: boolean; Passing: boolean }
}

/** The part of the engine's ladder the animator reads. */
interface LadderInfo {
  period: number
  full_period: number
  throws: (Omit<SimThrow, 'index'> & { index?: number })[]
}

/** A vanilla pattern's ladder (one period of it) as the animator's input. */
function simInputFromLadder(ladder: LadderInfo): SimInput {
  return {
    period: ladder.period,
    fullPeriod: ladder.full_period,
    throws: ladder.throws.map((t) => ({
      beat: t.beat,
      hand: t.hand,
      index: t.index ?? 0,
      height: t.height,
      to: t.to,
      prop: t.prop,
      orbit: t.orbit,
    })),
  }
}

/**
 * Reads a siteswap notation string into the `SimInput` @gojuggle/animator-core's
 * `buildSim` takes, via the Go siteswap engine (@gojuggle/siteswap-core)
 * rather than a second TS parser: parsing, validation, the site orbits and
 * the full period are Go's alone. The animator supports solo,
 * asynchronous, one-throw-per-beat (vanilla) patterns so far; the engine's
 * flags reject the others up front, with the reason, rather than silently
 * dropping throws.
 */
export async function parsePatternForAnimator(pattern: string): Promise<SimInput> {
  const info = await callGo<PatternInfo>((api) => api.info(pattern))
  if (!info.valid) throw new Error(info.error || `invalid pattern: ${pattern}`)
  if (info.flags.Passing) throw new Error('the animator only supports solo patterns for now')
  if (info.flags.Sync) throw new Error('the animator does not support synchronous patterns yet')
  if (info.flags.Multiplex) throw new Error('the animator does not support multiplex patterns yet')
  const ladder = await callGo<LadderInfo>((api) => api.ladder(pattern, 'full', '0'))
  return simInputFromLadder(ladder)
}
