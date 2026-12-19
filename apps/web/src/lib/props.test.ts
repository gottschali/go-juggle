import { describe, expect, it } from 'vitest'
import { countedProp, parsePropUsage, rankProps, shownProps, withPick } from './props'

describe('rankProps', () => {
  it("puts the juggler's own props first, in their order", () => {
    expect(rankProps({ balls: 9 }, ['rings', 'clubs']).slice(0, 3)).toEqual([
      'rings',
      'clubs',
      'balls',
    ])
  })
  it('starts with balls and clubs before anything is picked', () => {
    expect(rankProps({}).slice(0, 2)).toEqual(['balls', 'clubs'])
  })

  it('puts the most picked first, ties in the usual order', () => {
    expect(rankProps({ poi: 5, rings: 3, hoop: 3 }).slice(0, 4)).toEqual([
      'poi',
      'rings',
      'hoop',
      'balls',
    ])
  })
})

describe('shownProps', () => {
  const ranked = rankProps({})

  it('shows the first few when the selection is among them, or there is none', () => {
    expect(shownProps(ranked, 2, 'clubs')).toEqual(['balls', 'clubs'])
    expect(shownProps(ranked, 2, null)).toEqual(['balls', 'clubs'])
  })

  it('brings a selection from the overflow up front, pushing the last one out', () => {
    expect(shownProps(ranked, 2, 'poi')).toEqual(['balls', 'poi'])
  })
})

describe('parsePropUsage', () => {
  it('keeps the positive counts of known props', () => {
    expect(parsePropUsage({ poi: 2, clubs: 0, juggler: 4, rings: 'many' })).toEqual({ poi: 2 })
  })

  it('reads anything else as no usage', () => {
    expect(parsePropUsage(null)).toEqual({})
    expect(parsePropUsage('poi')).toEqual({})
  })
})

describe('withPick', () => {
  it('counts one more pick', () => {
    expect(withPick({ poi: 2 }, 'poi')).toEqual({ poi: 3 })
    expect(withPick({}, 'rings')).toEqual({ rings: 1 })
  })
})

describe('countedProp', () => {
  it("is the log's own prop, else the trick's, else none", () => {
    expect(countedProp('clubs', 'balls')).toBe('clubs')
    expect(countedProp(null, 'rings')).toBe('rings')
    expect(countedProp(undefined, null)).toBeNull()
  })
})
