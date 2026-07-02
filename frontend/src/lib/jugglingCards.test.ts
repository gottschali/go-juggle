import { describe, expect, test } from 'vitest'
import { enumerateCards } from './jugglingCards'

describe('enumerateCards — smallest cases', () => {
  test('b=0 has exactly 1 card (the empty no-throw card)', () => {
    const cards = enumerateCards(0, 1)
    expect(cards).toEqual([
      { arrival: [], departure: [], continuations: [], isThrow: false },
    ])
  })

  test('b=1, multiplex=1 has exactly 2 cards (b+1)', () => {
    const cards = enumerateCards(1, 1)
    expect(cards).toHaveLength(2)
    expect(cards).toContainEqual({
      arrival: [1], departure: [1], continuations: [], isThrow: false,
    })
    expect(cards).toContainEqual({
      arrival: [1], departure: [1], continuations: [], isThrow: true,
    })
  })

  test('b=2, multiplex=2 has exactly 7 cards (OEIS A003480)', () => {
    const cards = enumerateCards(2, 2)
    expect(cards).toHaveLength(7)
    // Hand-verified against the paper (Section 2, Figure 4/5 construction):
    expect(cards).toContainEqual({ arrival: [2], departure: [2], continuations: [], isThrow: false })
    expect(cards).toContainEqual({ arrival: [2], departure: [2], continuations: [], isThrow: true })
    expect(cards).toContainEqual({ arrival: [2], departure: [1, 1], continuations: [], isThrow: true })
    expect(cards).toContainEqual({ arrival: [1, 1], departure: [1, 1], continuations: [1], isThrow: false })
    expect(cards).toContainEqual({ arrival: [1, 1], departure: [2], continuations: [0], isThrow: true })
    expect(cards).toContainEqual({ arrival: [1, 1], departure: [1, 1], continuations: [0], isThrow: true })
    expect(cards).toContainEqual({ arrival: [1, 1], departure: [1, 1], continuations: [1], isThrow: true })
  })

  test('rejects invalid balls/multiplex', () => {
    expect(() => enumerateCards(-1, 1)).toThrow()
    expect(() => enumerateCards(1.5, 1)).toThrow()
    expect(() => enumerateCards(1, 0)).toThrow()
    expect(() => enumerateCards(1, Infinity)).not.toThrow()
  })
})
