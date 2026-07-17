// Minimal siteswap -> JIF conversion for vanilla (async, solo, non-multiplex)
// patterns. passist's own siteswap-to-JIF expansion lives only in their app
// bundle -- their reusable widget module has no handling for a
// `highLevelDescription`-only JIF (verified against animation-widget-standalone.mjs) --
// so this fills that gap using the throw values our own parser already extracts.
// JIF shape reference: docs/ANIMATOR_WORKPLAN.md M1 (passist src/lib/jif.mjs).
import { parseVanillaThrows, throwToChar } from './siteswapNotation'

export interface Jif {
  jugglers: { position: [number, number, number]; lookAt: [number, number, number] }[]
  limbs: { juggler: number; type: string }[]
  props: { color: string; type: string }[]
  throws: { time: number; duration: number; from: number; to: number; label: string }[]
  timeStretchFactor: number
  repetition: { period: number }
}

const PROP_COLORS = [
  '#c0392b',
  '#0c0d5d',
  '#f45d20',
  '#1e8449',
  '#8e44ad',
  '#d4ac0d',
  '#16a085',
  '#2c3e50',
]

/**
 * Builds a JIF for a vanilla siteswap. `propCount` should be the pattern's
 * already-validated ball count (e.g. SiteswapInfo.props) rather than
 * recomputed here. Returns null if the pattern isn't vanilla notation.
 */
export function vanillaSiteswapToJif(pattern: string, propCount: number): Jif | null {
  const vals = parseVanillaThrows(pattern)
  if (!vals || vals.length === 0 || propCount <= 0) return null
  const n = vals.length
  // Hands alternate strictly every beat; the hand assignment only realigns
  // with the pattern's own period once beat parity also repeats.
  const period = n % 2 === 0 ? n : n * 2

  const throws: Jif['throws'] = []
  for (let i = 0; i < period; i++) {
    const val = vals[i % n]
    if (val === 0) continue
    const from = i % 2
    const to = (from + val) % 2
    throws.push({ time: i, duration: val, from, to, label: throwToChar(val) })
  }

  return {
    jugglers: [{ position: [0, 0, 0], lookAt: [0, 0, 1] }],
    limbs: [
      { juggler: 0, type: 'right hand' },
      { juggler: 0, type: 'left hand' },
    ],
    props: Array.from({ length: propCount }, (_, i) => ({
      color: PROP_COLORS[i % PROP_COLORS.length],
      type: 'ball',
    })),
    throws,
    timeStretchFactor: 1,
    repetition: { period },
  }
}
