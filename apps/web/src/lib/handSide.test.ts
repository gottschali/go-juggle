import { describe, expect, it } from 'vitest'
import { isOneSided } from './handSide'

describe('isOneSided', () => {
  it('is true for an even period', () => {
    expect(isOneSided('7441')).toBe(true)
    expect(isOneSided('51')).toBe(true)
    expect(isOneSided('4413')).toBe(true)
  })

  it('is false for an odd period', () => {
    expect(isOneSided('531')).toBe(false)
    expect(isOneSided('3')).toBe(false)
    expect(isOneSided('97531')).toBe(false)
  })

  it('looks at the shortest period', () => {
    expect(isOneSided('33')).toBe(false)
    expect(isOneSided('531531')).toBe(false)
    expect(isOneSided('5151')).toBe(true)
  })

  it('is false without a vanilla siteswap', () => {
    expect(isOneSided(null)).toBe(false)
    expect(isOneSided('')).toBe(false)
    expect(isOneSided('(4,4)')).toBe(false)
  })
})
