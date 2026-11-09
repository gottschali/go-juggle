import { describe, expect, it } from 'vitest'
import { formatBeats } from './polyrhythm'

describe('formatBeats', () => {
  it('writes whole beats as they are', () => {
    expect(formatBeats(6, 3)).toBe('2')
    expect(formatBeats(5)).toBe('5')
  })

  it('writes the rest as a reduced superscript fraction', () => {
    expect(formatBeats(8, 3)).toBe('2²⁄₃')
    expect(formatBeats(3, 6)).toBe('¹⁄₂')
    expect(formatBeats(23, 12)).toBe('1¹¹⁄₁₂')
  })
})
