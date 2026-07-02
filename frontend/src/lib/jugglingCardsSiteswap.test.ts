import { describe, expect, test } from 'vitest'
import type { JugglingCard } from './jugglingCards'
import { formatThrows, siteswapFromCards } from './jugglingCardsSiteswap'

describe('siteswapFromCards', () => {
  test('null for a non-closed sequence', () => {
    const notClosed: JugglingCard[] = [
      { arrival: [2], departure: [1, 1], continuations: [], isThrow: true },
    ]
    expect(siteswapFromCards(notClosed)).toBeNull()
  })

  test('a single self-loop card with the "shift down, new ball at the back" embedding gives "3" (b=3, multiplex=1)', () => {
    // Hand-derived per the paper's Theorem 9 proof: q2 -> r1, q3 -> r2 (shift
    // down by one), leaving the *last* departure slot for the freshly thrown
    // ball — this is what makes the pattern actually cycle. Traced by hand:
    // ball starts at departure-index 2, moves 2 -> departure[continueTo[2]=1]
    // -> departure[continueTo[1]=0] -> arrival-index 0 at the 3rd beat = height 3.
    const cascade: JugglingCard[] = [
      { arrival: [1, 1, 1], departure: [1, 1, 1], continuations: [0, 1], isThrow: true },
    ]
    expect(siteswapFromCards(cascade)).toEqual([[3]])
  })

  test('a single self-loop card with k=1 (arrival=[2]) gives a 2-ball multiplex height-1 pattern', () => {
    const bothAtOnce: JugglingCard[] = [
      { arrival: [2], departure: [2], continuations: [], isThrow: true },
    ]
    expect(siteswapFromCards(bothAtOnce)).toEqual([[1, 1]])
  })
})

describe('formatThrows', () => {
  test('formats heights, brackets multiplex beats, and "0" for rests', () => {
    expect(formatThrows([[3]]).notation).toBe('3')
    expect(formatThrows([[1, 1]]).notation).toBe('[11]')
    expect(formatThrows([[10], []]).notation).toBe('a0')
  })

  test('isValid is true for a genuinely valid pattern and false for an inconsistent one', () => {
    expect(formatThrows([[3]]).isValid).toBe(true)
    // [3, 2]: landing times (0+3)%2=1 and (1+2)%2=1 collide (not a permutation
    // of 0,1) — not a valid siteswap. (Careful: repeating one equal height,
    // e.g. [[5],[5]], IS always valid — don't use that as the invalid case.)
    expect(formatThrows([[3], [2]]).isValid).toBe(false)
  })
})
