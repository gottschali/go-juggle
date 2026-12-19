import { describe, expect, it } from 'vitest'
import type { Trick } from '../api/types'
import { conflictingFields, defaultPicks, fieldValues, mergedInput } from './trickMerge'

const trick = (fields: Partial<Trick>): Trick =>
  ({
    id: fields.siteswap ?? fields.name,
    name: null,
    siteswap: null,
    description: null,
    difficulty: null,
    numProps: null,
    prop: null,
    ...fields,
  }) as Trick

const bare = trick({ siteswap: '1663', numProps: 4 })
const named = trick({ name: 'Kronberg', siteswap: '6631', description: 'Up the hill', numProps: 4 })
const other = trick({ name: 'PLZ 3166', siteswap: '3166', difficulty: 5 })

describe('fieldValues', () => {
  it('lists the distinct values in trick order, without blanks', () => {
    expect(fieldValues([bare, named, other], 'siteswap')).toEqual(['1663', '6631', '3166'])
    expect(fieldValues([bare, named], 'numProps')).toEqual([4])
    expect(fieldValues([bare, trick({ description: '  ' })], 'description')).toEqual([])
  })
})

describe('conflictingFields', () => {
  it('names the fields the tricks disagree on', () => {
    expect(conflictingFields([bare, named])).toEqual(['siteswap'])
    expect(conflictingFields([bare, named, other])).toEqual(['name', 'siteswap'])
  })
})

describe('defaultPicks', () => {
  it("takes the pattern for the siteswap and the kept trick's values for the rest", () => {
    expect(defaultPicks([bare, named, other], other, '6631')).toEqual({
      name: 'PLZ 3166',
      siteswap: '6631',
      description: 'Up the hill',
      difficulty: 5,
      numProps: 4,
    })
  })

  it("falls back to the kept trick's siteswap without the pattern among them", () => {
    expect(defaultPicks([bare, other], bare, '6631').siteswap).toBe('1663')
  })
})

describe('mergedInput', () => {
  it('turns the picks into trick fields, leaving the unpicked out', () => {
    expect(mergedInput({ name: 'Kronberg', siteswap: '6631', numProps: 4 })).toEqual({
      name: 'Kronberg',
      siteswap: '6631',
      description: undefined,
      difficulty: undefined,
      numProps: 4,
      prop: undefined,
    })
  })

  it("keeps a trick's prop, which the update would otherwise clear", () => {
    const clubs = trick({ siteswap: '6631', prop: 'clubs' })
    const picks = defaultPicks([bare, clubs], bare)
    expect(picks.prop).toBe('clubs')
    expect(mergedInput(picks).prop).toBe('clubs')
  })
})
