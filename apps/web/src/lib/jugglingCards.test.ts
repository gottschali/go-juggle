import { describe, expect, test } from 'vitest'
import { enumerateCards, groupByArrival, isClosedSequence, newArrivalCounts } from './jugglingCards'

describe('enumerateCards - smallest cases', () => {
  test('b=0 has exactly 1 card (the empty no-throw card)', () => {
    const cards = enumerateCards(0, 1)
    expect(cards).toEqual([{ arrival: [], departure: [], continuations: [], isThrow: false }])
  })

  test('b=1, multiplex=1 has exactly 2 cards (b+1)', () => {
    const cards = enumerateCards(1, 1)
    expect(cards).toHaveLength(2)
    expect(cards).toContainEqual({
      arrival: [1],
      departure: [1],
      continuations: [],
      isThrow: false,
    })
    expect(cards).toContainEqual({
      arrival: [1],
      departure: [1],
      continuations: [],
      isThrow: true,
    })
  })

  test('b=2, multiplex=2 has exactly 7 cards (OEIS A003480)', () => {
    const cards = enumerateCards(2, 2)
    expect(cards).toHaveLength(7)
    // Hand-verified against the paper (Section 2, Figure 4/5 construction):
    expect(cards).toContainEqual({
      arrival: [2],
      departure: [2],
      continuations: [],
      isThrow: false,
    })
    expect(cards).toContainEqual({ arrival: [2], departure: [2], continuations: [], isThrow: true })
    expect(cards).toContainEqual({
      arrival: [2],
      departure: [1, 1],
      continuations: [],
      isThrow: true,
    })
    expect(cards).toContainEqual({
      arrival: [1, 1],
      departure: [1, 1],
      continuations: [1],
      isThrow: false,
    })
    expect(cards).toContainEqual({
      arrival: [1, 1],
      departure: [2],
      continuations: [0],
      isThrow: true,
    })
    expect(cards).toContainEqual({
      arrival: [1, 1],
      departure: [1, 1],
      continuations: [0],
      isThrow: true,
    })
    expect(cards).toContainEqual({
      arrival: [1, 1],
      departure: [1, 1],
      continuations: [1],
      isThrow: true,
    })
  })

  test('rejects invalid balls/multiplex', () => {
    expect(() => enumerateCards(-1, 1)).toThrow()
    expect(() => enumerateCards(1.5, 1)).toThrow()
    expect(() => enumerateCards(1, 0)).toThrow()
    expect(() => enumerateCards(1, Infinity)).not.toThrow()
  })
})

describe('enumerateCards - card counts match the paper', () => {
  test('multiplex=1 gives b+1 cards (classic Ehrenborg-Readdy count)', () => {
    for (let b = 0; b <= 8; b++) {
      expect(enumerateCards(b, 1)).toHaveLength(b + 1)
    }
  })

  test('multiplex=Infinity matches OEIS A003480 (paper p.7)', () => {
    const expected = [1, 2, 7, 24, 82, 280, 956, 3264, 11144]
    expected.forEach((count, b) => {
      expect(enumerateCards(b, Infinity)).toHaveLength(count)
    })
  })

  test('multiplex=2 matches the paper (p.16)', () => {
    const expected = [1, 2, 7, 17, 41, 91, 195, 403, 812]
    expected.forEach((count, b) => {
      expect(enumerateCards(b, 2)).toHaveLength(count)
    })
  })
})

function adjacencyMatrix(cards: ReturnType<typeof enumerateCards>, order: number[][]): number[][] {
  const key = (c: number[]) => c.join(',')
  const indexOf = new Map(order.map((c, i) => [key(c), i]))
  const matrix = order.map(() => order.map(() => 0))
  for (const card of cards) {
    const i = indexOf.get(key(card.arrival))
    const j = indexOf.get(key(card.departure))
    if (i === undefined || j === undefined) {
      throw new Error(`unexpected composition ${card.arrival} -> ${card.departure}`)
    }
    matrix[i][j] += 1
  }
  return matrix
}

describe('enumerateCards - exact adjacency matrix (paper Section 3, page 9)', () => {
  test('A_2 (unbounded), vertices (2), (1,1)', () => {
    const cards = enumerateCards(2, Infinity)
    const order = [[2], [1, 1]]
    expect(adjacencyMatrix(cards, order)).toEqual([
      [2, 1],
      [1, 3],
    ])
  })

  test('A_3 (unbounded), vertices (3), (2,1), (1,2), (1,1,1)', () => {
    const cards = enumerateCards(3, Infinity)
    const order = [[3], [2, 1], [1, 2], [1, 1, 1]]
    expect(adjacencyMatrix(cards, order)).toEqual([
      [2, 1, 1, 1],
      [1, 3, 2, 3],
      [1, 1, 2, 0],
      [0, 1, 1, 4],
    ])
  })
})

describe('enumerateCards - invariants hold for every generated card', () => {
  test('every card satisfies Definition 1 and is duplicate-free', () => {
    for (let balls = 0; balls <= 5; balls++) {
      for (let multiplex = 1; multiplex <= 4; multiplex++) {
        const cards = enumerateCards(balls, multiplex)
        const seen = new Set<string>()
        for (const card of cards) {
          const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
          expect(sum(card.arrival)).toBe(balls)
          expect(sum(card.departure)).toBe(balls)
          expect(Math.max(0, ...card.arrival)).toBeLessThanOrEqual(multiplex)
          expect(Math.max(0, ...card.departure)).toBeLessThanOrEqual(multiplex)
          expect(card.continuations).toHaveLength(Math.max(0, card.arrival.length - 1))

          for (let i = 0; i < card.continuations.length; i++) {
            if (i > 0) expect(card.continuations[i]).toBeGreaterThan(card.continuations[i - 1])
            expect(card.arrival[i + 1]).toBeLessThanOrEqual(card.departure[card.continuations[i]])
          }

          const key = JSON.stringify(card)
          expect(seen.has(key)).toBe(false)
          seen.add(key)
        }
      }
    }
  })
})

describe('groupByArrival', () => {
  test('groups cards by their arrival composition', () => {
    const cards = enumerateCards(2, 2)
    const groups = groupByArrival(cards)
    expect(groups.get('2')).toHaveLength(3)
    expect(groups.get('1,1')).toHaveLength(4)
  })
})

describe('isClosedSequence', () => {
  test('false for an empty sequence', () => {
    expect(isClosedSequence([])).toBe(false)
  })

  test('true when the last departure equals the first arrival', () => {
    const cards = enumerateCards(2, 2)
    const twoTwo = cards.find(
      (c) => c.arrival.join() === '2' && c.departure.join() === '2' && c.isThrow,
    )!
    expect(isClosedSequence([twoTwo])).toBe(true)
  })

  test('false when the sequence does not return to its start', () => {
    const cards = enumerateCards(2, 2)
    const toSplit = cards.find((c) => c.arrival.join() === '2' && c.departure.join() === '1,1')!
    expect(isClosedSequence([toSplit])).toBe(false)
  })
})

describe('Theorem 9 - period-1 pattern count equals partitions of b', () => {
  test('tr(A_b) - sum_{i<b} tr(A_i) equals p(b) for b=0..8', () => {
    const partitions = [1, 1, 2, 3, 5, 7, 11, 15, 22] // p(0..8), OEIS A000041
    const selfLoopCount = (b: number) =>
      enumerateCards(b, Infinity).filter(
        (c) =>
          c.arrival.length === c.departure.length &&
          c.arrival.every((v, i) => v === c.departure[i]),
      ).length // tr(A_b): every closed walk of length 1, throw or no-throw

    let sumOfSmaller = 0
    for (let b = 0; b <= 8; b++) {
      const trace = selfLoopCount(b)
      expect(trace - sumOfSmaller).toBe(partitions[b])
      sumOfSmaller += trace
    }
  })
})

describe('newArrivalCounts', () => {
  test('empty map for a no-throw card', () => {
    const card = { arrival: [1, 1], departure: [1, 1], continuations: [1], isThrow: false }
    expect(newArrivalCounts(card)).toEqual(new Map())
  })

  test('k=1 throw card: all balls are new at the single departure slot', () => {
    // arrival=[2] -> departure=[2]: both balls were q1 (nothing continues), so
    // both are "new" at departure-index 0.
    const card = { arrival: [2], departure: [2], continuations: [], isThrow: true }
    expect(newArrivalCounts(card)).toEqual(new Map([[0, 2]]))
  })

  test('throw card with a continuing group: only the uncovered remainder is new', () => {
    // arrival=[1,1,1] -> departure=[1,1,1], continuations=[0,1] (the b=3
    // cascade self-loop hand-verified in Task 4 of the math-library plan):
    // arrival-index1 covers departure-index0 fully (1<=1), arrival-index2
    // covers departure-index1 fully (1<=1), so only departure-index2 (not
    // covered by any continuation) is new.
    const card = { arrival: [1, 1, 1], departure: [1, 1, 1], continuations: [0, 1], isThrow: true }
    expect(newArrivalCounts(card)).toEqual(new Map([[2, 1]]))
  })

  test('a continuation that only partially fills a slot leaves a remainder', () => {
    // arrival=[1,1] -> departure=[2]: continuation embeds 1 ball into
    // departure-index0 (size 2), leaving 1 new ball for that same slot.
    const card = { arrival: [1, 1], departure: [2], continuations: [0], isThrow: true }
    expect(newArrivalCounts(card)).toEqual(new Map([[0, 1]]))
  })
})
