import { describe, expect, it } from 'vitest'
import { emptyPatternFilter, patternFilterFromJson, type PatternFilter } from './patternFilter'
import { urlParams, type UrlParamName } from './urlState'

const parse = <N extends UrlParamName>(name: N, value: string) =>
  urlParams[name].parser.parse(value)
const serialize = <N extends UrlParamName>(name: N, value: unknown) =>
  (urlParams[name].parser.serialize as (v: unknown) => string)(value)

describe('urlParams', () => {
  it('reads back every default it writes', () => {
    for (const [name, entry] of Object.entries(urlParams)) {
      if (entry.default === null) continue
      const parser = entry.parser as unknown as {
        parse: (v: string) => unknown
        serialize: (v: unknown) => string
        eq: (a: unknown, b: unknown) => boolean
      }
      const parsed = parser.parse(parser.serialize(entry.default))
      expect(parser.eq(parsed, entry.default), name).toBe(true)
    }
  })

  it('gives each page one meaning per key', () => {
    // Keys several entries share must belong to different pages; the
    // shared names are the ones every page reads the same way.
    const byKey = new Map<string, string[]>()
    for (const [name, entry] of Object.entries(urlParams)) {
      byKey.set(entry.key, [...(byKey.get(entry.key) ?? []), name])
    }
    expect(byKey.get('shared.pattern')).toEqual(['pattern'])
    expect(byKey.get('q')).toEqual(['search'])
    expect(byKey.get('page')).toEqual(['page'])
    expect(byKey.get('tab')).toEqual(['trickLibraryTab', 'profileTab'])
  })

  it('pushes a history entry only for a tab', () => {
    const pushing = Object.entries(urlParams)
      .filter(([, entry]) => (entry.parser as { history?: string }).history === 'push')
      .map(([name]) => name)
    expect(pushing).toEqual(['trickLibraryTab', 'profileTab'])
  })

  it('reads counts from 1 up, and nothing else', () => {
    expect(parse('page', '3')).toBe(3)
    expect(parse('page', '0')).toBeNull()
    expect(parse('page', '-2')).toBeNull()
    expect(parse('page', '1.5')).toBeNull()
    expect(parse('page', 'two')).toBeNull()
  })

  it('accepts zero balls and bounds the matrix dimensions', () => {
    expect(parse('matrixProps', '0')).toBe(0)
    expect(parse('matrixProps', '')).toBeNull()
    expect(parse('matrixProps', '36')).toBeNull()
    expect(parse('matrixPeriod', '12')).toBe(12)
    expect(parse('matrixPeriod', '13')).toBeNull()
    expect(parse('matrixPeriod', '4294967296')).toBeNull()
  })

  it('reads a range as written, and refuses one upside down', () => {
    expect(parse('generatorHeight', '2-7')).toEqual([2, 7])
    expect(serialize('generatorHeight', [2, 7])).toBe('2-7')
    expect(parse('generatorHeight', '7-2')).toBeNull()
    expect(parse('generatorHeight', '7')).toBeNull()
  })

  it('writes a descending sort with a minus', () => {
    expect(parse('sort', '-lastPracticedAt')).toEqual({
      columnAccessor: 'lastPracticedAt',
      direction: 'desc',
    })
    expect(parse('sort', 'max_height')).toEqual({ columnAccessor: 'max_height', direction: 'asc' })
    expect(serialize('sort', { columnAccessor: 'name', direction: 'desc' })).toBe('-name')
    expect(parse('sort', 'name;drop')).toBeNull()
    expect(parse('sort', '__proto__')).toBeNull()
    expect(parse('sort', '-constructor')).toBeNull()
  })

  it('keeps the valid numbers of a list', () => {
    expect(parse('trickProps', '3,5,x')).toEqual([3, 5])
    expect(serialize('trickProps', [3, 5])).toBe('3,5')
  })

  it("reads the generator's links as it always wrote them", () => {
    expect(parse('generatorModes', 'prime=include,excited=only')).toMatchObject({
      prime: 'include',
      excited: 'only',
      repeated: 'exclude',
    })
    expect(parse('generatorSorters', 'height=desc,props=asc')).toEqual([
      { key: 'height', direction: 'desc' },
      { key: 'props', direction: 'asc' },
    ])
    expect(parse('generatorSorters', 'nonsense')).toBeNull()
    expect(parse('generatorLimit', '1000')).toBe('1000')
    expect(parse('generatorLimit', '7')).toBeNull()
  })

  it('accepts only the rhythms there are', () => {
    expect(parse('rhythm', '3:2')).toBe('3:2')
    expect(parse('rhythm', '7:5')).toBeNull()
  })

  it("clamps the animator's settings to their ranges and rounds what it writes", () => {
    expect(parse('animatorTempo', '9')).toBe(6)
    expect(parse('animatorSpeed', 'fast')).toBeNull()
    expect(serialize('animatorSpeed', 0.7500001)).toBe('0.75')
  })

  it('writes only the narrowing part of a pattern filter', () => {
    const filter: PatternFilter = { ...emptyPatternFilter, modes: { prime: 'only' } }
    const written = serialize('trickPatternFilter', filter)
    expect(JSON.parse(written)).toEqual({ modes: { prime: 'only' } })
    expect(parse('trickPatternFilter', written)).toEqual(filter)
  })
})

describe('patternFilterFromJson', () => {
  it('keeps what is well formed and drops the rest', () => {
    expect(
      patternFilterFromJson({
        modes: { prime: 'only', nonsense: 'only', excited: 'sometimes' },
        heightRange: [2, 'x'],
        multiplex: { op: '>=', value: 2 },
        heights: { 4: 'exclude', x: 'must', 5: 'maybe' },
        custom: [
          { field: 'period', op: '<', value: 4 },
          { field: 'nope', op: '<', value: 4 },
        ],
      }),
    ).toEqual({
      ...emptyPatternFilter,
      modes: { prime: 'only' },
      multiplex: { op: '>=', value: 2 },
      heights: { 4: 'exclude' },
      custom: [{ field: 'period', op: '<', value: 4 }],
    })
  })

  it('is null for what is not an object', () => {
    expect(patternFilterFromJson([1, 2])).toBeNull()
    expect(patternFilterFromJson('prime')).toBeNull()
  })
})
