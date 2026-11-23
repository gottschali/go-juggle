import { describe, expect, it } from 'vitest'
import { looksLikeSiteswap } from './siteswapDetect'

describe('looksLikeSiteswap', () => {
  it('accepts patterns in every notation', () => {
    for (const s of [
      '3',
      '531',
      ' 744 ',
      'b1',
      '(4,2x)*',
      '[33]1',
      '(6x,4)*',
      '[43]14',
      '<3p|3p>',
      '({4,4,4},{6,6})',
    ]) {
      expect(looksLikeSiteswap(s)).toBe(true)
    }
  })

  it('rejects names and words', () => {
    for (const s of [
      '',
      '   ',
      'cascade',
      'abc',
      '5 ball cascade',
      'Mills Mess',
      '4b shower',
      '531!?',
    ]) {
      expect(looksLikeSiteswap(s)).toBe(false)
    }
  })
})
