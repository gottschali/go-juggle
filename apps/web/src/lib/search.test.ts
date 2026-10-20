import { describe, expect, it } from 'vitest'
import { looseOptionsFilter, matchesSearch } from './search'

describe('matchesSearch', () => {
  it('finds a trick when each searched word starts one of its words', () => {
    expect(matchesSearch('5b cascade', '5 cascade')).toBe(true)
    expect(matchesSearch('5b cascade', 'cascade 5')).toBe(true)
    expect(matchesSearch('Mills Mess', 'mi me')).toBe(true)
  })

  it('still matches plain substrings', () => {
    expect(matchesSearch('5b cascade', 'b casc')).toBe(true)
    expect(matchesSearch('97531', '753')).toBe(true)
  })

  it('needs every word', () => {
    expect(matchesSearch('5b cascade', '5 shower')).toBe(false)
    expect(matchesSearch('5b cascade', '7 cascade')).toBe(false)
  })

  it('matches everything for an empty search', () => {
    expect(matchesSearch('anything', '  ')).toBe(true)
  })
})

describe('looseOptionsFilter', () => {
  it('filters plain and grouped options', () => {
    const options = [
      { value: 'a', label: '5b cascade' },
      {
        group: 'Built-in',
        items: [
          { value: 'b', label: '3 cascade' },
          { value: 'c', label: 'Mills Mess' },
        ],
      },
    ]
    expect(looseOptionsFilter({ options, search: 'cascade', limit: 10 })).toEqual([
      { value: 'a', label: '5b cascade' },
      { group: 'Built-in', items: [{ value: 'b', label: '3 cascade' }] },
    ])
  })
})
