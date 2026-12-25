import { readFileSync } from 'node:fs'
import { Ajv2020 } from 'ajv/dist/2020.js'
import { describe, expect, it } from 'vitest'
import { JifError, parseJif } from './parse'
import { jifJsonSchema } from './schema'
import { serializeJif } from './serialize'

// passist's JIF examples (fixtures/jif/, see
// animator-core/fixtures/README.md). Round-tripping is on normalized
// documents: parse(serialize(parse(text))) equals parse(text), not the
// original bytes, since parsing rewrites the shorthands (2-element points,
// top-level period).
const fixtureDir = new URL('../fixtures/jif/', import.meta.url)
const fixture = (name: string) => readFileSync(new URL(name, fixtureDir), 'utf8')
const FIXTURES = ['531.jif', '6x4.jif', 'holy_grail.jif', 'swinging_door.jif']

const LIMBS = '[{"juggler":0,"type":"right hand"},{"juggler":0,"type":"left hand"}]'
const JUGGLERS = '[{"position":[0,0,0],"lookAt":[0,0,1]}]'

describe('parseJif over passist fixtures', () => {
  it.each(FIXTURES)('%s parses and round-trips', (name) => {
    const jif = parseJif(fixture(name))
    expect(parseJif(serializeJif(jif))).toEqual(jif)
  })

  it.each(FIXTURES)('%s matches the published JSON Schema', (name) => {
    const validate = new Ajv2020({ strict: false }).compile(jifJsonSchema())
    expect(validate(JSON.parse(fixture(name))), JSON.stringify(validate.errors)).toBe(true)
  })

  it('6x4.jif: moves the top-level period into repetition', () => {
    const jif = parseJif(fixture('6x4.jif'))
    expect(jif.props).toHaveLength(5)
    expect(jif.repetition).toEqual({ period: 12 })
    expect(jif).not.toHaveProperty('period')
    expect(jif.timeStretchFactor).toBe(1) // absent in the file; defaulted
    expect(jif.throws.every((t) => t.prop !== undefined)).toBe(true)
  })

  it('holy_grail.jif: multi-juggler placement and timeStretchFactor survive', () => {
    const jif = parseJif(fixture('holy_grail.jif'))
    expect(jif.jugglers.map((j) => j.name)).toEqual(['A', 'B'])
    expect(jif.jugglers[0].position).toEqual([1.6, 0, 0])
    expect(jif.limbs).toHaveLength(4)
    expect(jif.timeStretchFactor).toBe(2)
  })

  it('swinging_door.jif: limb/prop permutations survive', () => {
    const jif = parseJif(fixture('swinging_door.jif'))
    expect(jif.repetition).toEqual({
      period: 2,
      limbPermutation: [1, 0, 3, 2],
      propPermutation: [4, 5, 6, 7, 3, 2, 0, 1],
    })
  })

  it('531.jif: highLevelDescription and valid survive', () => {
    const jif = parseJif(fixture('531.jif'))
    expect(jif.highLevelDescription).toEqual({ type: 'vanillaSiteswap', description: '531' })
    expect(jif.valid).toBe(true)
    expect(jif.repetition).toEqual({ period: 6 })
  })
})

describe('parseJif normalization', () => {
  it('expands 2-element points to [x, 0, z]', () => {
    const jif = parseJif(
      '{"jugglers":[{"position":[1.5,2],"lookAt":[0,0]}],"limbs":[],"props":[],"throws":[]}',
    )
    expect(jif.jugglers[0].position).toEqual([1.5, 0, 2])
    expect(jif.jugglers[0].lookAt).toEqual([0, 0, 0])
  })

  it('reads trailing commas, as passist writes them, and leaves strings alone', () => {
    const jif = parseJif(
      `{"meta":{"name":"a,] \\",}",},"jugglers":${JUGGLERS},"limbs":${LIMBS},"props":[],"throws":[
        {"time":0,"duration":3,"from":0,"to":1,},
      ],}`,
    )
    expect(jif.meta?.name).toBe('a,] ",}')
    expect(jif.throws).toHaveLength(1)
  })

  it('reads long and unclosed strings once', () => {
    const name = 'x'.repeat(9_000_000)
    const doc = `{"meta":{"name":"${name}"},"jugglers":[],"limbs":[],"props":[],"throws":[],}`
    expect(parseJif(doc).meta?.name).toHaveLength(name.length)
    // Took minutes when every quote started a scan to the end.
    expect(() => parseJif('["' + 'a\\"'.repeat(200_000))).toThrow(JifError)
  })

  it('sorts throws by time', () => {
    const jif = parseJif(
      `{"jugglers":${JUGGLERS},"limbs":${LIMBS},"props":[],"throws":[{"time":3,"duration":3,"from":0,"to":1},{"time":1,"duration":3,"from":1,"to":0}]}`,
    )
    expect(jif.throws.map((t) => t.time)).toEqual([1, 3])
  })
})

describe('parseJif rejects what is not JIF', () => {
  const rejects = (text: string, path: (string | number)[]) => {
    let error: unknown
    try {
      parseJif(text)
    } catch (err) {
      error = err
    }
    expect(error).toBeInstanceOf(JifError)
    expect((error as JifError).issues.map((i) => i.path)).toContainEqual(path)
  }

  it('rejects text that is not JSON', () => {
    expect(() => parseJif('nope')).toThrow(JifError)
    expect(() => parseJif('{"jugglers": [],} x')).toThrow(JifError)
  })

  it('rejects a missing required field', () => {
    rejects('{"jugglers":[],"limbs":[],"props":[]}', ['throws'])
  })

  it('rejects a point that is not 2 or 3 numbers', () => {
    rejects('{"jugglers":[{"position":[1],"lookAt":[0,0,1]}],"limbs":[],"props":[],"throws":[]}', [
      'jugglers',
      0,
      'position',
    ])
  })

  it('rejects a throw to a limb that does not exist', () => {
    rejects(
      `{"jugglers":${JUGGLERS},"limbs":${LIMBS},"props":[],"throws":[{"time":0,"duration":3,"from":0,"to":9}]}`,
      ['throws', 0, 'to'],
    )
  })

  it('rejects a permutation that is not one', () => {
    rejects(
      `{"jugglers":${JUGGLERS},"limbs":${LIMBS},"props":[],"throws":[],"repetition":{"period":2,"limbPermutation":[1,1]}}`,
      ['repetition', 'limbPermutation'],
    )
  })
})
