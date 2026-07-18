import { describe, expect, it } from 'vitest'
import { orbitDecomposition } from '@gojuggle/animator-core'
import { callGo } from '@gojuggle/siteswap-core'

// docs/ANIMATOR_WORKPLAN.md M3 item 3: oracle test cross-validating
// @gojuggle/animator-core's orbitDecomposition (used internally by
// buildSim) against the real Go siteswap engine -- the single source of
// truth for siteswap facts per packages/CLAUDE.md. Lives here (not in
// animator-core) because animator-core must stay free of siteswap-core per
// the pure-core boundary; animator-react already depends on both.
interface Info {
  props: number
  orbits?: string[]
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

    // Ball count = mean throw height (the M3 "ball count = mean" oracle),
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

    // Go's `orbits` lists one entry per *ball* (vanilla.go's Orbits() walks
    // `props`-many starting phases independently), not one per distinct
    // index-group -- balls sharing a group get duplicate entries, and two
    // *different* groups can coincidentally produce identical content when
    // their height sequences are rotations of each other (verified against
    // "35223": groups {0,3} and {2,4} both canonicalize to "32" despite
    // being physically distinct 1-ball orbits). Content-based dedup would
    // therefore undercount groups.
    //
    // The robust invariant instead compares the *multiset of per-ball
    // orbit lengths*: a group of index-length L with k = sum(heights)/n
    // balls (n = the full period; a fact that holds because each ball
    // completes exactly one trip around the group per n beats in steady
    // state) contributes k copies of length L. This survives the content
    // collision above and was hand-verified against all patterns below.
    const expectedLengths = cycles
      .flatMap((cyc) => {
        const sum = cyc.reduce((acc, i) => acc + vals[i], 0)
        const balls = sum / n
        expect(Number.isInteger(balls)).toBe(true)
        return Array<number>(balls).fill(cyc.length)
      })
      .sort((a, b) => a - b)
    const actualLengths = (info.orbits ?? []).map((s) => s.length).sort((a, b) => a - b)
    expect(actualLengths).toEqual(expectedLengths)
  })
})
