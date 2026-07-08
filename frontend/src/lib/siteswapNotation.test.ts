import { describe, expect, it } from 'vitest'
import { formatThrows, parseVanillaThrows, throwToChar } from './siteswapNotation'

describe('throwToChar', () => {
  it('uses digits then letters for throws of 10 and above', () => {
    expect(throwToChar(0)).toBe('0')
    expect(throwToChar(9)).toBe('9')
    expect(throwToChar(10)).toBe('a')
    expect(throwToChar(35)).toBe('z')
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
  })

  it('handles API throw values: strings, objects, and empty input', () => {
    expect(formatThrows(['5', { height: 10 }, 3])).toBe('5a3')
    expect(formatThrows([])).toBe('')
    expect(formatThrows(undefined)).toBe('')
  })
})
