import { describe, expect, it } from 'vitest'
import { compilePatternQuery, looseOptionsFilter, matchesSearch } from './search'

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

describe('compilePatternQuery', () => {
  const plain = (text: string) => compilePatternQuery({ text, regex: false })
  const regex = (text: string) => compilePatternQuery({ text, regex: true })

  it('matches everything without a search', () => {
    expect(plain('  ').matches(null)).toBe(true)
    expect(regex('').matches('531')).toBe(true)
  })

  it('finds notation by substring and by rotation, names loosely', () => {
    expect(plain('53').matches('531')).toBe(true)
    expect(plain('153').matches('531')).toBe(true)
    expect(plain('mi me').matches(null, 'Mills Mess')).toBe(true)
    expect(plain('7').matches('531', 'Cascade')).toBe(false)
  })

  it('reads a regular expression over notation and name, ignoring case', () => {
    expect(regex('^5.1$').matches('531')).toBe(true)
    expect(regex('^5.1$').matches('5311')).toBe(false)
    expect(regex('^mills').matches(null, 'Mills Mess')).toBe(true)
    expect(regex('\\[').matches('[33]33')).toBe(true)
  })

  it('reports a broken regular expression and matches nothing', () => {
    const q = regex('[3')
    expect(q.error).toBeTruthy()
    expect(q.matches('[33]33')).toBe(false)
    expect(plain('[3').error).toBeNull()
  })
})
