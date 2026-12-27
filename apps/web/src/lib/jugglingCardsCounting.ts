// Count patterns by transfer matrix and Möbius inversion (Butler, Choi, Kim
// and Seo, “Enumerating Multiplex Juggling Patterns”, J. Integer Seq. 22,
// 2019, Observation 7 and Theorems 8 and 12).
//
// Use enumerateCards' capacity-limited graph. Skip the exact-ball correction
// because closed walks with idle tracks count here. JugglingCardsSequence
// warns about parked balls separately.

import { enumerateCards, type JugglingCard } from './jugglingCards'

const compositionKey = (composition: number[]) => composition.join(',')

/** The card-transition multigraph (Section 5 of the paper): vertices are
 * distinct arrival/departure compositions, weighted by the number of cards
 * between them. */
function buildAdjacency(cards: JugglingCard[]): bigint[][] {
  const vertices = new Set<string>()
  for (const card of cards) {
    vertices.add(compositionKey(card.arrival))
    vertices.add(compositionKey(card.departure))
  }
  const index = new Map([...vertices].map((v, i) => [v, i]))
  const size = index.size
  const matrix: bigint[][] = Array.from({ length: size }, () => new Array(size).fill(0n))
  for (const card of cards) {
    const from = index.get(compositionKey(card.arrival))!
    const to = index.get(compositionKey(card.departure))!
    matrix[from][to] += 1n
  }
  return matrix
}

function multiply(a: bigint[][], b: bigint[][]): bigint[][] {
  const size = a.length
  const out: bigint[][] = Array.from({ length: size }, () => new Array(size).fill(0n))
  for (let i = 0; i < size; i++) {
    for (let k = 0; k < size; k++) {
      if (a[i][k] === 0n) continue
      for (let j = 0; j < size; j++) {
        out[i][j] += a[i][k] * b[k][j]
      }
    }
  }
  return out
}

function identity(size: number): bigint[][] {
  return Array.from({ length: size }, (_, i) =>
    Array.from({ length: size }, (_, j) => (i === j ? 1n : 0n)),
  )
}

function matrixPower(matrix: bigint[][], exponent: number): bigint[][] {
  let result = identity(matrix.length)
  let base = matrix
  let exp = exponent
  while (exp > 0) {
    if (exp & 1) result = multiply(result, base)
    base = multiply(base, base)
    exp >>= 1
  }
  return result
}

const trace = (matrix: bigint[][]) => matrix.reduce((sum, row, i) => sum + row[i], 0n)

function divisorsOf(n: number): number[] {
  const out: number[] = []
  for (let d = 1; d <= n; d++) if (n % d === 0) out.push(d)
  return out
}

/** Mobius function via trial division; `n` is a small period divisor, so this stays cheap. */
function mobius(n: number): number {
  let x = n
  let sign = 1
  for (let p = 2; p * p <= x; p++) {
    if (x % p === 0) {
      x /= p
      if (x % p === 0) return 0
      sign = -sign
    }
  }
  if (x > 1) sign = -sign
  return sign
}

/**
 * The number of distinct juggling patterns of minimal period exactly
 * `period`, reachable from the capacity-`multiplex` cards for `balls` balls
 * (closed walks through the card graph, grouped by rotation).
 */
export function countPatterns(balls: number, multiplex: number, period: number): bigint {
  if (period < 1) return 0n
  const matrix = buildAdjacency(enumerateCards(balls, multiplex))
  const closedWalks = (n: number) => trace(matrixPower(matrix, n))
  const minimalPeriodSequences = divisorsOf(period).reduce(
    (sum, d) => sum + BigInt(mobius(period / d)) * closedWalks(d),
    0n,
  )
  return minimalPeriodSequences / BigInt(period)
}
