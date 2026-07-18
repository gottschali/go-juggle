import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseJlHands, serializeJlHands, type JlHandsJuggler } from './jlHands'

// docs/ANIMATOR_WORKPLAN.md M3 item 5: JL `hands=` strings round-trip. Two
// directions of confidence:
// 1. parseJlHands agrees with the extractor's stored output for all 123
//    tables in jl-hands.json (the extractor, extract-jl-hands.mjs, is the
//    same algorithm ported -- this pins the library port against drift).
// 2. serialize -> parse is the identity on the parsed representation
//    (byte-identity with input is not the contract; input may use `^n`
//    repeats and spacing that canonical form drops).
interface JlHandsDoc {
  patterns: { title: string; hands: string; jugglers: JlHandsJuggler[] }[]
}

const doc = JSON.parse(
  readFileSync(new URL('../../../data/animator/presets/jl-hands.json', import.meta.url), 'utf8'),
) as JlHandsDoc

describe(`hands= grammar over jl-hands.json (${doc.patterns.length} tables)`, () => {
  it.each(doc.patterns.map((p) => [p.title, p] as const))('%s', (_title, p) => {
    const parsed = parseJlHands(p.hands)
    expect(parsed).toEqual(p.jugglers)
    expect(parseJlHands(serializeJlHands(parsed))).toEqual(parsed)
  })
})

describe('hands= grammar corners', () => {
  it('expands (…)^n repeats', () => {
    expect(parseJlHands('((10)(20).)^2')).toEqual(parseJlHands('(10)(20).(10)(20).'))
  })

  it('honors an explicit C catch marker and round-trips it', () => {
    const parsed = parseJlHands('(10)C(20)(30).')
    expect(parsed[0].beats[0].catchIndex).toBe(1)
    expect(serializeJlHands(parsed)).toBe('(10)C(20)(30).')
  })

  it('parses null (interpolate) coords and 3-component (x,z,y) order', () => {
    const [j] = parseJlHands('(1,2,3)-(4).')
    expect(j.beats[0].coords).toEqual([[1, 3, 2], null, [4, 0, 0]])
    expect(serializeJlHands([j])).toBe('(1,2,3)-(4).')
  })

  it('splits multiple jugglers on |', () => {
    expect(parseJlHands('(10)(20).|(30)(40).')).toHaveLength(2)
  })

  it('rejects malformed beats', () => {
    expect(() => parseJlHands('(10).')).toThrow(/fewer than 2/)
    expect(() => parseJlHands('-(10)(20).')).toThrow(/no throw coord/)
    expect(() => parseJlHands('(10)C(20)C(30).')).toThrow(/two catches/)
  })
})
