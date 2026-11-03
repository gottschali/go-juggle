import { describe, expect, it } from 'vitest'
import { parsePatternForAnimator } from './parsePattern'

describe('parsePatternForAnimator', () => {
  it('reads a vanilla pattern: its throws, props, orbits and full period', async () => {
    expect(await parsePatternForAnimator('531')).toEqual({
      period: 3,
      fullPeriod: 6,
      throws: [
        { beat: 0, hand: 0, index: 0, height: 5, to: 1, prop: 0, orbit: 0 },
        { beat: 1, hand: 1, index: 0, height: 3, to: 0, prop: 1, orbit: 1 },
        { beat: 2, hand: 0, index: 0, height: 1, to: 1, prop: 2, orbit: 0 },
        { beat: 3, hand: 1, index: 0, height: 5, to: 0, prop: 2, orbit: 0 },
        { beat: 4, hand: 0, index: 0, height: 3, to: 1, prop: 1, orbit: 1 },
        { beat: 5, hand: 1, index: 0, height: 1, to: 0, prop: 0, orbit: 0 },
      ],
    })
  })

  it('reads a sync pattern: both hands throw together every other beat', async () => {
    const input = await parsePatternForAnimator('(4,2x)(2x,4)')
    expect(input.fullPeriod).toBe(4)
    expect(input.throws.filter((t) => t.beat === 0).map((t) => [t.hand, t.to])).toEqual([
      [0, 0],
      [1, 0],
    ])
  })

  it('reads a multiplex: a hand throws several props on one beat', async () => {
    const input = await parsePatternForAnimator('[43]23')
    expect(input.throws.filter((t) => t.beat === 0).map((t) => t.index)).toEqual([0, 1])
  })

  it('leaves a rest out of the throws', async () => {
    const input = await parsePatternForAnimator('504')
    expect(input.period).toBe(3)
    expect(input.throws.some((t) => t.beat % 3 === 1)).toBe(false)
    expect(input.throws).toHaveLength(12)
  })

  it.each([
    ['<3p|3p>', /solo/],
    ['54', /invalid siteswap/],
  ])('rejects %s, saying why', async (pattern, reason) => {
    await expect(parsePatternForAnimator(pattern)).rejects.toThrow(reason)
  })
})
