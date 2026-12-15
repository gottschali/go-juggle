import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { importJml } from './jmlImport'

const fixture = (name: string) =>
  readFileSync(
    new URL(`../../../../packages/animator-core/fixtures/jml/${name}.jml`, import.meta.url),
    'utf8',
  )

describe('importJml', () => {
  it("takes the pattern's own siteswap, tempo and dwell", () => {
    const imported = importJml(fixture('clawing-423'), '531')
    expect(imported.pattern).toBe('423')
    expect(imported.title).toBe('Clawing')
    expect(imported.doc.period).toBe(6)
    expect(imported.tempo).toBeCloseTo(5.25, 2)
    expect(imported.dwellPct).toBeGreaterThan(0)
    expect(imported.dwellPct).toBeLessThan(100)
    expect(imported.offBeat).toBe(false)
  })

  it('fits a pattern without a siteswap onto the one shown', () => {
    const imported = importJml(fixture('sync-44'), '(4,4)')
    expect(imported.pattern).toBe('(4,4)')
    expect(imported.doc.period).toBe(2)
  })

  it('says why it cannot read the text', () => {
    expect(() => importJml('3 balls', '3')).toThrow(
      /Not a pattern the animator can read: no <pattern>/,
    )
    expect(() => importJml(fixture('sync-44'), '')).toThrow(/no base siteswap/)
  })
})
