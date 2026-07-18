import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseJif } from './parse'
import { serializeJif } from './serialize'

// docs/ANIMATOR_WORKPLAN.md M3 item 5: jif-io round-trips over the passist
// fixtures (data/animator/fixtures/jif/, copied verbatim from passist
// static/api/examples at M1). The round-trip contract is on *normalized*
// documents: parse(serialize(parse(text))) deep-equals parse(text) with no
// new warnings -- byte-identity with the originals is impossible since the
// originals include non-strict JSON (6x4's trailing commas) and legacy
// spellings (top-level period) that normalization intentionally rewrites.
const fixtureDir = new URL('../../../data/animator/fixtures/jif/', import.meta.url)
const fixture = (name: string) => readFileSync(new URL(name, fixtureDir), 'utf8')
const FIXTURES = ['531.jif', '6x4.jif', 'holy_grail.jif', 'swinging_door.jif']

describe('parseJif over passist fixtures', () => {
  it.each(FIXTURES)('%s parses without warnings and round-trips', (name) => {
    const { jif, warnings } = parseJif(fixture(name))
    expect(warnings).toEqual([])
    const again = parseJif(serializeJif(jif))
    expect(again.warnings).toEqual([])
    expect(again.jif).toEqual(jif)
  })

  it('6x4.jif: survives trailing commas, hoists top-level period', () => {
    const { jif } = parseJif(fixture('6x4.jif'))
    expect(jif.props).toHaveLength(5)
    expect(jif.repetition).toEqual({ period: 12 })
    expect(jif.timeStretchFactor).toBe(1) // absent in the file; defaulted
    expect(jif.throws.every((t) => t.prop !== undefined)).toBe(true)
  })

  it('holy_grail.jif: multi-juggler placement and timeStretchFactor survive', () => {
    const { jif } = parseJif(fixture('holy_grail.jif'))
    expect(jif.jugglers.map((j) => j.name)).toEqual(['A', 'B'])
    expect(jif.jugglers[0].position).toEqual([1.6, 0, 0])
    expect(jif.limbs).toHaveLength(4)
    expect(jif.timeStretchFactor).toBe(2)
  })

  it('swinging_door.jif: limb/prop permutations survive', () => {
    const { jif } = parseJif(fixture('swinging_door.jif'))
    expect(jif.repetition).toEqual({
      period: 2,
      limbPermutation: [1, 0, 3, 2],
      propPermutation: [4, 5, 6, 7, 3, 2, 0, 1],
    })
  })

  it('531.jif: highLevelDescription and valid survive', () => {
    const { jif } = parseJif(fixture('531.jif'))
    expect(jif.highLevelDescription).toEqual({ type: 'vanillaSiteswap', description: '531' })
    expect(jif.valid).toBe(true)
    expect(jif.repetition).toEqual({ period: 6 })
  })
})

describe('parseJif degradation (advisory warnings, never throws on content)', () => {
  it('expands 2-element positions at height 0', () => {
    const { jif, warnings } = parseJif(
      '{"jugglers":[{"position":[1.5,2],"lookAt":[0,0]}],"limbs":[],"props":[],"throws":[]}',
    )
    expect(warnings).toEqual([])
    expect(jif.jugglers[0].position).toEqual([1.5, 0, 2])
    expect(jif.jugglers[0].lookAt).toEqual([0, 0, 0])
  })

  it('degrades a malformed permutation to identity with a warning', () => {
    const { jif, warnings } = parseJif(
      '{"jugglers":[],"limbs":[{"juggler":0,"type":"right hand"},{"juggler":0,"type":"left hand"}],"props":[],"throws":[],"repetition":{"period":2,"limbPermutation":[1,1]}}',
    )
    expect(warnings).toHaveLength(1)
    expect(jif.repetition).toEqual({ period: 2 })
  })

  it('filters throws referencing missing limbs and sorts the rest by time', () => {
    const { jif, warnings } = parseJif(
      '{"jugglers":[],"limbs":[{"juggler":0,"type":"right hand"}],"props":[],"throws":[{"time":3,"duration":3,"from":0,"to":0},{"time":0,"duration":3,"from":0,"to":9},{"time":1,"duration":3,"from":0,"to":0}]}',
    )
    expect(warnings).toHaveLength(1)
    expect(jif.throws.map((t) => t.time)).toEqual([1, 3])
  })
})
