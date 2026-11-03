import { describe, expect, it } from 'vitest'
import { parsePatternForAnimator } from './parsePattern'

describe('parsePatternForAnimator', () => {
  it('reads a vanilla pattern: its throws, orbits and full period', async () => {
    expect(await parsePatternForAnimator('531')).toEqual({
      period: 3,
      fullPeriod: 6,
      throws: [
        { beat: 0, height: 5, orbit: 0 },
        { beat: 1, height: 3, orbit: 1 },
        { beat: 2, height: 1, orbit: 0 },
      ],
    })
  })

  it('leaves a rest out of the throws', async () => {
    const input = await parsePatternForAnimator('504')
    expect(input.period).toBe(3)
    expect(input.throws.map((t) => t.beat)).toEqual([0, 2])
  })

  it.each([
    ['(4,4)', /synchronous/],
    ['(6x,4)*', /synchronous/],
    ['[43]1', /multiplex/],
    ['<3p|3p>', /solo/],
    ['54', /invalid siteswap/],
  ])('rejects %s, saying why', async (pattern, reason) => {
    await expect(parsePatternForAnimator(pattern)).rejects.toThrow(reason)
  })
})
