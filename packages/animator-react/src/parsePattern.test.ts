import { describe, expect, it } from 'vitest'
import { parsePatternForAnimator } from './parsePattern'

describe('parsePatternForAnimator', () => {
  it('returns the throw heights of a vanilla pattern', async () => {
    expect(await parsePatternForAnimator('531')).toEqual([5, 3, 1])
    expect(await parsePatternForAnimator('504')).toEqual([5, 0, 4])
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
