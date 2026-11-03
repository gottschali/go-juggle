import { describe, expect, it } from 'vitest'
import { orbitDecomposition } from '@gojuggle/animator-core'
import { callGo } from '@gojuggle/siteswap-core'

// Oracle test cross-validating @gojuggle/animator-core's orbitDecomposition (used internally by
// buildSim) against the real Go siteswap engine -- the single source of
// truth for siteswap facts (packages/README.md). Lives here (not in
// animator-core) because animator-core must stay free of siteswap-core per
// the pure-core boundary; animator-react already depends on both.
interface Info {
  props: number
  site_orbits?: string[]
  is_single_orbit?: boolean
}

const PATTERNS: Record<string, number[]> = {
  '3': [3],
  '42': [4, 2],
  '441': [4, 4, 1],
  '531': [5, 3, 1],
  '51': [5, 1],
  '504': [5, 0, 4],
  '97531': [9, 7, 5, 3, 1],
  b97531: [11, 9, 7, 5, 3, 1],
}

describe('orbit decomposition vs the Go siteswap engine', () => {
  it.each(Object.entries(PATTERNS))('%s', async (notation, vals) => {
    const info = await callGo<Info>((api) => api.info(notation))
    const n = vals.length

    // Ball count = mean throw height,
    // cross-checked against the Go engine's own prop count.
    const mean = vals.reduce((a, b) => a + b, 0) / n
    expect(info.props).toBe(mean)

    const { cycles } = orbitDecomposition(vals)

    // Go's IsSingleOrbit special-cases patterns containing a rest (0): they
    // are "never single-orbit" even if their nonzero positions form one
    // connected cycle (see pkg/siteswap/vanilla.go's doc comment), unlike
    // orbitDecomposition which just skips zero positions entirely.
    const expectedSingleOrbit = cycles.length === 1 && !vals.includes(0)
    expect(Boolean(info.is_single_orbit)).toBe(expectedSingleOrbit)

    // Go's `site_orbits` lists one notation per cycle of the landing
    // permutation (gaps skipped, as orbitDecomposition does), however many
    // props share it, so its lengths are the cycles' lengths.
    const expectedLengths = cycles.map((cyc) => cyc.length).sort((a, b) => a - b)
    const actualLengths = (info.site_orbits ?? []).map((s) => s.length).sort((a, b) => a - b)
    expect(actualLengths).toEqual(expectedLengths)
  })
})
