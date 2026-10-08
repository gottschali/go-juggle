import { describe, expect, it } from 'vitest'
import { parseJlHands, serializeJlHands } from './jlHands'

// All of Juggling Lab's basic_solo.jml tables are tested where they live,
// in @gojuggle/animator-presets (jlHands.test.ts); these are the grammar's
// corners.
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
