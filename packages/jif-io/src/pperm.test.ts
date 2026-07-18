import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { orbitDecomposition, gcd } from '@gojuggle/animator-core'

// docs/ANIMATOR_WORKPLAN.md M3 item 3, JML half: cross-validate
// orbitDecomposition against the `pperm` attributes in the Juggling Lab JML
// fixtures. The naive M1 reading ("pperm cycles are exactly our orbit
// decomposition") is wrong; the real semantics, from the JL source
// (SiteswapPattern.kt, JmlSymmetry.kt, MhnPattern.findPrimaryThrows):
//
// - <symmetry type="delay" pperm delay> maps beat i -> i + delay with the
//   prop paths permuted by pperm, where delay (in beats) is the MHN period.
// - For vanilla async patterns with an *odd* period n, JL doubles the
//   period ("switchrepeat", so the repeat also swaps hands), so the delay
//   window covers d = 2 traversals of the n-beat pattern; even n gives
//   d = 1.
// - Per single traversal, each orbit group with k balls advances its balls
//   cyclically by one step: a k-cycle. Over the delay window that's the
//   k-cycle to the d-th power, which splits into gcd(k, d) cycles of
//   length k / gcd(k, d).
//
// So the oracle compares pperm's cycle-length multiset (labels depend on
// JL's path-numbering, which we don't reimplement) against that
// prediction. Verified to distinguish: 423's pperm is (1)(2)(3), identity,
// precisely *because* its 2-ball orbit squares away under period doubling.
interface Fixture {
  name: string
  vals: number[]
  ppermCycles: number[][]
}

const fixtureDir = new URL('../../../data/animator/fixtures/jml/', import.meta.url)

const parseHeights = (pattern: string): number[] =>
  [...pattern].map((ch) => {
    const d = parseInt(ch, 36)
    if (Number.isNaN(d)) throw new Error(`bad height '${ch}' in ${pattern}`)
    return d
  })

function loadVanillaFixtures(): Fixture[] {
  const fixtures: Fixture[] = []
  for (const name of readdirSync(fixtureDir).sort()) {
    if (!name.endsWith('.jml')) continue
    const xml = readFileSync(new URL(name, fixtureDir), 'utf8')
    const base = /<basepattern notation="siteswap">([\s\S]*?)<\/basepattern>/.exec(xml)
    const pperm = /<symmetry type="delay" pperm="([^"]+)"/.exec(xml)
    if (!base || !pperm) continue
    const patternParam = base[1]
      .split(';')
      .map((s) => s.trim())
      .find((s) => s.startsWith('pattern='))
    const pattern = patternParam?.slice('pattern='.length)
    // vanilla async only: sync/multiplex notation and multi-param strings
    // without semicolons (martin.jml) fall outside this oracle's model
    if (!pattern || !/^[0-9a-z]+$/.test(pattern)) continue
    const ppermCycles = [...pperm[1].matchAll(/\(([^)]*)\)/g)].map((m) =>
      m[1].split(',').map((x) => parseInt(x.trim(), 10)),
    )
    fixtures.push({ name, vals: parseHeights(pattern), ppermCycles })
  }
  return fixtures
}

const fixtures = loadVanillaFixtures()

describe('JML delay-symmetry pperm vs orbit decomposition', () => {
  it('covers the expected vanilla-async fixtures', () => {
    expect(fixtures.map((f) => f.name)).toEqual([
      'burkes-barrage.jml',
      'clawing-423.jml',
      'eating-an-apple.jml',
      'flash-333355500.jml',
      'highlighted-balls.jml',
      'rubensteins-revenge.jml',
    ])
  })

  it.each(fixtures)('$name', ({ vals, ppermCycles }) => {
    const n = vals.length
    const balls = vals.reduce((a, b) => a + b, 0) / n
    expect(Number.isInteger(balls)).toBe(true)

    // pperm must be a permutation of exactly the pattern's paths 1..balls
    const elements = ppermCycles.flat().sort((a, b) => a - b)
    expect(elements).toEqual(Array.from({ length: balls }, (_, i) => i + 1))

    const d = n % 2 === 1 ? 2 : 1
    const { cycles } = orbitDecomposition(vals)
    const predicted = cycles
      .flatMap((cyc) => {
        const k = cyc.reduce((acc, i) => acc + vals[i], 0) / n
        expect(Number.isInteger(k)).toBe(true)
        const g = gcd(k, d)
        return Array<number>(g).fill(k / g)
      })
      .sort((a, b) => a - b)
    const actual = ppermCycles.map((c) => c.length).sort((a, b) => a - b)
    expect(actual).toEqual(predicted)
  })
})
