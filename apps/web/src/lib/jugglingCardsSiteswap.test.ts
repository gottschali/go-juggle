import { describe, expect, test } from 'vitest'
import type { JugglingCard } from './jugglingCards'
import { cardsFromSiteswap, formatThrows, siteswapFromCards } from './jugglingCardsSiteswap'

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
    // ball - this is what makes the pattern actually cycle. Traced by hand:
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
  test('formats heights, brackets multiplex beats, and "0" for rests', async () => {
    expect((await formatThrows([[3]])).notation).toBe('3')
    expect((await formatThrows([[1, 1]])).notation).toBe('[11]')
    expect((await formatThrows([[10], []])).notation).toBe('a0')
  })

  test('isValid is true for a genuinely valid pattern and false for an inconsistent one', async () => {
    expect((await formatThrows([[3]])).isValid).toBe(true)
    // [3, 2]: landing times (0+3)%2=1 and (1+2)%2=1 collide (not a permutation
    // of 0,1) - not a valid siteswap. (Careful: repeating one equal height,
    // e.g. [[5],[5]], IS always valid - don't use that as the invalid case.)
    expect((await formatThrows([[3], [2]])).isValid).toBe(false)
  })

  test('a sequence with no throws at all is invalid, not a crash', async () => {
    // Selecting a single no-throw card produces throws = [[]]. universal-siteswap's
    // validate() computes maxHeight via Math.max(...[]) (-Infinity) across every
    // beat when nothing is ever thrown, then does `new Array(-Infinity)` and
    // throws RangeError - this must be caught before reaching the library.
    await expect(formatThrows([[]])).resolves.not.toThrow()
    expect((await formatThrows([[]])).isValid).toBe(false)
    expect((await formatThrows([[], []])).isValid).toBe(false)
  })
})

describe('cardsFromSiteswap', () => {
  test('error for empty input', async () => {
    expect(await cardsFromSiteswap('   ')).toEqual({ error: 'Enter a siteswap.' })
  })

  test('error for an invalid pattern', async () => {
    expect('error' in (await cardsFromSiteswap('54'))).toBe(true) // average height 4.5, not an integer ball count
  })

  test.each(['3', '441', '522', '[43]23', '40', '50505'])(
    'round-trips %s through cards and back',
    async (pattern) => {
      const parsed = await cardsFromSiteswap(pattern)
      if ('error' in parsed) throw new Error(`expected ${pattern} to parse, got: ${parsed.error}`)

      const throws = siteswapFromCards(parsed.cards)
      expect(throws).not.toBeNull()

      const { notation, isValid } = await formatThrows(throws!)
      expect(isValid).toBe(true)
      expect(notation).toBe(pattern)

      const averageHeight = throws!.flat().reduce((a, b) => a + b, 0) / throws!.length
      expect(averageHeight).toBe(parsed.balls)
    },
  )

  test('rejects sync patterns (cards only model a single async juggler)', async () => {
    const result = await cardsFromSiteswap('(4,4)')
    expect('error' in result).toBe(true)
  })
})
