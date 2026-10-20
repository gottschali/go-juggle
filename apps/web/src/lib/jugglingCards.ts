//
// Butler-Choi-Kim-Seo juggling cards (multiplex hand capacity), derived
// directly from "Enumerating Multiplex Juggling Patterns", J. Integer Seq.
// 22 (2019), Section 2 (Definition 1, Lemma 2/3) and Section 6 (capacity
// kappa). See docs/superpowers/specs/2026-07-02-juggling-cards-math-design.md.

export interface JugglingCard {
  /** Composition (q1,...,qk) of `balls`: groups about to land, soonest first. q1 is the bottom/thrown group. */
  arrival: number[]
  /** Composition (r1,...,rl) of `balls` after the throw. */
  departure: number[]
  /**
   * Length `arrival.length - 1`: continuations[i] is the 0-based index into
   * `departure` that `arrival[i + 1]` embeds into (strictly increasing).
   * `arrival[0]` (q1) is not represented here - for a throw it's dropped
   * and redistributed; for a no-throw it implicitly maps to `departure[0]`.
   */
  continuations: number[]
  /** False only for the trivial (identity) card: arrival === departure. */
  isThrow: boolean
}

function assertValidParams(balls: number, multiplex: number): void {
  if (!Number.isInteger(balls) || balls < 0) {
    throw new Error(`balls must be a non-negative integer, got ${balls}`)
  }
  const validMultiplex = multiplex === Infinity || (Number.isInteger(multiplex) && multiplex >= 1)
  if (!validMultiplex) {
    throw new Error(`multiplex must be a positive integer or Infinity, got ${multiplex}`)
  }
}

/** All compositions of `total` with every part in 1..maxPart (empty composition when total is 0). */
function compositions(total: number, maxPart: number): number[][] {
  if (total === 0) return [[]]
  const out: number[][] = []
  const limit = Math.min(maxPart, total)
  for (let first = 1; first <= limit; first++) {
    for (const rest of compositions(total - first, maxPart)) {
      out.push([first, ...rest])
    }
  }
  return out
}

/** Every way to split each part of `departure` into a continuing amount (0..part). */
function* shadingsOf(departure: number[]): Generator<number[]> {
  if (departure.length === 0) {
    yield []
    return
  }
  const [first, ...rest] = departure
  for (const restShading of shadingsOf(rest)) {
    for (let amount = 0; amount <= first; amount++) {
      yield [amount, ...restShading]
    }
  }
}

/**
 * Enumerates all capacity-`multiplex` cards for `balls` balls (Section 6:
 * both arrival and departure compositions restricted to parts <= multiplex).
 */
export function enumerateCards(balls: number, multiplex: number): JugglingCard[] {
  assertValidParams(balls, multiplex)
  const cards: JugglingCard[] = []

  for (const departure of compositions(balls, multiplex)) {
    // No-throw: identity embedding. arrival[0] implicitly continues to
    // departure[0] (not stored); arrival[1..] map identically to departure[1..].
    cards.push({
      arrival: departure.slice(),
      departure: departure.slice(),
      continuations: departure.slice(1).map((_, i) => i + 1),
      isThrow: false,
    })

    // Throw cards: every shading of `departure` (Lemma 2/3) gives a distinct
    // card. q1 = whatever balls aren't accounted for by continuing groups.
    for (const shading of shadingsOf(departure)) {
      const q1 = balls - shading.reduce((sum, amount) => sum + amount, 0)
      if (q1 < 1 || q1 > multiplex) continue // q1 === 0 duplicates the no-throw card above

      const continuations: number[] = []
      const continuing: number[] = []
      shading.forEach((amount, index) => {
        if (amount > 0) {
          continuations.push(index)
          continuing.push(amount)
        }
      })

      cards.push({
        arrival: [q1, ...continuing],
        departure: departure.slice(),
        continuations,
        isThrow: true,
      })
    }
  }

  return cards
}

export function groupByArrival(cards: JugglingCard[]): Map<string, JugglingCard[]> {
  const groups = new Map<string, JugglingCard[]>()
  for (const card of cards) {
    const key = card.arrival.join(',')
    const group = groups.get(key)
    if (group) group.push(card)
    else groups.set(key, [card])
  }
  return groups
}

/** A sequence is closed (repeatable as a pattern) when the last card's departure equals the first card's arrival. */
export function isClosedSequence(cards: JugglingCard[]): boolean {
  if (cards.length === 0) return false
  const first = cards[0].arrival
  const last = cards[cards.length - 1].departure
  return first.length === last.length && first.every((v, i) => v === last[i])
}

/**
 * For a throw card, the departure-index -> count of freshly-thrown balls
 * landing there (i.e. not already accounted for by a continuing group).
 * Empty for a non-throw card. Shared by the siteswap height-tracer
 * (jugglingCardsSiteswap.ts) and the card diagram (JugglingCardDiagram),
 * which both need to know which departure slots receive new content.
 */
export function newArrivalCounts(card: JugglingCard): Map<number, number> {
  const counts = new Map<number, number>()
  if (!card.isThrow) return counts

  const embeddedAt = new Map<number, number>()
  card.continuations.forEach((departureIndex, i) =>
    embeddedAt.set(departureIndex, card.arrival[i + 1]),
  )

  card.departure.forEach((size, index) => {
    const extra = size - (embeddedAt.get(index) ?? 0)
    if (extra > 0) counts.set(index, extra)
  })
  return counts
}
