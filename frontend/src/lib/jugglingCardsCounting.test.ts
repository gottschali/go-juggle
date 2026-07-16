import { describe, expect, test } from 'vitest'
import { enumerateCards, type JugglingCard } from './jugglingCards'
import { countPatterns } from './jugglingCardsCounting'

function bruteForceClosedWalks(cards: JugglingCard[], length: number): number {
  const key = (c: number[]) => c.join(',')
  let count = 0

  function walk(current: JugglingCard[]) {
    if (current.length === length) {
      if (key(current[current.length - 1].departure) === key(current[0].arrival)) count++
      return
    }
    const last = current[current.length - 1]
    for (const card of cards) {
      if (last && key(last.departure) !== key(card.arrival)) continue
      walk([...current, card])
    }
  }

  walk([])
  return count
}

function divisorsOf(n: number): number[] {
  const out: number[] = []
  for (let d = 1; d <= n; d++) if (n % d === 0) out.push(d)
  return out
}

describe('countPatterns', () => {
  test('sum over divisors of d * countPatterns(d) reconstructs the brute-force closed-walk count', () => {
    // Independent check of the whole pipeline (matrix build/power/trace,
    // Mobius inversion, division) against a plain DFS over the card graph,
    // via the identity closedWalks(n) = sum_{d|n} d * countPatterns(d).
    const balls = 2
    const multiplex = 2
    const cards = enumerateCards(balls, multiplex)
    for (const n of [1, 2, 3, 4]) {
      const brute = bruteForceClosedWalks(cards, n)
      const reconstructed = divisorsOf(n).reduce(
        (sum, d) => sum + d * Number(countPatterns(balls, multiplex, d)),
        0,
      )
      expect(reconstructed).toBe(brute)
    }
  })

  test('vanilla (multiplex 1): every card is a self-loop, so period-1 patterns equal b+1', () => {
    expect(countPatterns(3, 1, 1)).toBe(4n)
    expect(countPatterns(5, 1, 1)).toBe(6n)
  })

  test('returns 0 for a non-positive period', () => {
    expect(countPatterns(3, 1, 0)).toBe(0n)
    expect(countPatterns(3, 1, -1)).toBe(0n)
  })
})
