import { describe, expect, it } from 'vitest'
import { parseVanillaThrows } from './siteswapNotation'
import { isValidVanilla } from './siteswapExplorer'
import { randomThrows } from './randomThrows'

describe('randomThrows', () => {
  it('rolls 3 to 7 digits with a whole average, not already a siteswap', () => {
    const lengths = new Set<number>()
    for (let i = 0; i < 500; i++) {
      const throws = parseVanillaThrows(randomThrows())!
      lengths.add(throws.length)
      expect(throws.length).toBeGreaterThanOrEqual(3)
      expect(throws.length).toBeLessThanOrEqual(7)
      expect(throws.every((h) => h >= 0 && h <= 9)).toBe(true)
      expect(throws.reduce((a, b) => a + b, 0) % throws.length).toBe(0)
      expect(isValidVanilla(throws)).toBe(false)
    }
    expect([...lengths].sort()).toEqual([3, 4, 5, 6, 7])
  })
})
