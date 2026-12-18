import { describe, expect, it } from 'vitest'
import {
  labelHeights,
  rowsOnOneLine,
  parseMultiplexBeats,
  parseSyncBeats,
  formatThrows,
  isSameSiteswap,
  matchesRotation,
  parseVanillaThrows,
  throwToChar,
} from './siteswapNotation'

describe('throwToChar', () => {
  it('uses digits then letters for throws of 10 and above', () => {
    expect(throwToChar(0)).toBe('0')
    expect(throwToChar(9)).toBe('9')
    expect(throwToChar(10)).toBe('a')
    expect(throwToChar(24)).toBe('o')
    // p is the pass modifier, so higher throws take digits (ADR 0007)
    expect(throwToChar(25)).toBe('25')
    expect(throwToChar(-1)).toBe('')
  })
})

describe('parseVanillaThrows', () => {
  it('parses digit notation', () => {
    expect(parseVanillaThrows('531')).toEqual([5, 3, 1])
  })

  it('parses letters as heights >= 10', () => {
    expect(parseVanillaThrows('b1')).toEqual([11, 1])
  })

  it('is case-insensitive', () => {
    expect(parseVanillaThrows('B1')).toEqual([11, 1])
  })

  it('rejects multiplex and sync notation', () => {
    expect(parseVanillaThrows('[33]')).toBeNull()
    expect(parseVanillaThrows('(4,4)')).toBeNull()
  })

  it('rejects empty input', () => {
    expect(parseVanillaThrows('  ')).toBeNull()
  })
})

describe('formatThrows', () => {
  it('round-trips digits and letters', () => {
    expect(formatThrows([5, 3, 1])).toBe('531')
    expect(formatThrows([11, 1])).toBe('b1')
    expect(formatThrows([25, 1, 3])).toBe('25,1,3')
  })

  it('handles API throw values: strings, objects, and empty input', () => {
    expect(formatThrows(['5', { height: 10 }, 3])).toBe('5a3')
    expect(formatThrows([])).toBe('')
    expect(formatThrows(undefined)).toBe('')
  })
})

describe('isSameSiteswap', () => {
  it('matches rotations', () => {
    expect(isSameSiteswap('531', '315')).toBe(true)
    expect(isSameSiteswap('531', '153')).toBe(true)
    expect(isSameSiteswap('[34]1', '1[34]')).toBe(true)
    expect(isSameSiteswap('97531', '97531')).toBe(true)
  })

  it('ignores spaces and case', () => {
    expect(isSameSiteswap('a1', '1A')).toBe(true)
    expect(isSameSiteswap('5 3 1', '531')).toBe(true)
  })

  it('tells different patterns apart', () => {
    expect(isSameSiteswap('531', '513')).toBe(false)
    expect(isSameSiteswap('3', '33')).toBe(false)
    expect(isSameSiteswap('', '')).toBe(false)
  })
})

describe('matchesRotation', () => {
  it('finds a pattern written from another throw', () => {
    expect(matchesRotation('6631', '1663')).toBe(true)
    expect(matchesRotation('6631', '3166')).toBe(true)
    expect(matchesRotation('6631', '16')).toBe(true)
  })

  it('ignores spaces and case', () => {
    expect(matchesRotation('b97531', '1B9')).toBe(true)
  })

  it('rejects a longer search, another pattern, and brackets', () => {
    expect(matchesRotation('531', '5313')).toBe(false)
    expect(matchesRotation('531', '55')).toBe(false)
    expect(matchesRotation('[34]1', '1[34]')).toBe(false)
    expect(matchesRotation('531', '')).toBe(false)
  })
})

describe('parseSyncBeats', () => {
  it('splits sync notation into its pairs', () => {
    expect(parseSyncBeats('(4,4)')).toEqual(['(4,4)'])
    expect(parseSyncBeats(' (6X, 4)([44x],2) ')).toEqual(['(6x,4)', '([44x],2)'])
  })

  it('spells out an asterisk as the pairs mirrored', () => {
    expect(parseSyncBeats('(4,2x)*')).toEqual(['(4,2x)', '(2x,4)'])
  })

  it('is null for anything but sync pairs', () => {
    expect(parseSyncBeats('531')).toBeNull()
    expect(parseSyncBeats('[33]3')).toBeNull()
    expect(parseSyncBeats('<(4,4)|(4,4)>')).toBeNull()
    expect(parseSyncBeats('(4,4')).toBeNull()
  })
})

describe('parseMultiplexBeats', () => {
  it('reads each beat as the heights it throws', () => {
    expect(parseMultiplexBeats('[43]14')).toEqual([[4, 3], [1], [4]])
    expect(parseMultiplexBeats('531')).toEqual([[5], [3], [1]])
  })

  it('rejects sync and passing notation', () => {
    expect(parseMultiplexBeats('(4,2x)')).toBeNull()
    expect(parseMultiplexBeats('<3p|3p>')).toBeNull()
  })
})

describe('labelHeights', () => {
  it('reads a graph edge label, bracketed or not', () => {
    expect(labelHeights('[43]')).toEqual([4, 3])
    expect(labelHeights('5')).toEqual([5])
    expect(labelHeights('(4x,2)')).toEqual([4, 2])
    expect(labelHeights('(4,[3x2])')).toEqual([4, 3, 2])
    expect(labelHeights('<3p|3p>')).toBeNull()
  })
})

describe('rowsOnOneLine', () => {
  it('joins pasted rows with |', () => {
    expect(rowsOnOneLine('3B 3  3\r\n3A 3  3\n')).toBe('3B 3  3 | 3A 3  3')
  })
  it('leaves another notation wrapped over lines to the field', () => {
    expect(rowsOnOneLine('<3p33|\n3p33>')).toBe('<3p33|\n3p33>')
  })
  it('leaves one line alone', () => {
    expect(rowsOnOneLine(' 531 ')).toBe(' 531 ')
  })
})
