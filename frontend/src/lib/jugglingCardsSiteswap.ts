//
// Converts between BCKS card sequences (./jugglingCards.ts) and siteswap
// notation. The paper only defines cards and counts closed walks through
// them (Lemma 2/3, Theorem 12) — it does not specify this reconstruction,
// so it's original to this project and verified by round-tripping known
// patterns (see jugglingCardsSiteswap.test.ts and Task 5's round-trip tests).

import { Siteswap, VanillaSiteswap } from 'universal-siteswap'
import { isClosedSequence, type JugglingCard } from './jugglingCards'
import { throwToChar } from './siteswapStateGraph'

interface CardStep {
  isThrow: boolean
  /** arrival-index -> departure-index, for groups that continue (excludes q1 on a throw). */
  continueTo: Map<number, number>
  /** departure-index -> count of freshly-thrown balls landing there (throw cards only). */
  newAt: Map<number, number>
}

function precomputeStep(card: JugglingCard): CardStep {
  const continueTo = new Map<number, number>()

  if (!card.isThrow) {
    // A non-throw card is always the identity (arrival === departure elementwise,
    // guaranteed by every JugglingCard producer) — map every position straight
    // across rather than reinterpreting `continuations`, whose indexing convention
    // differs between producers (enumerateCards vs. this file's cardsFromThrows).
    card.arrival.forEach((_, i) => continueTo.set(i, i))
    return { isThrow: false, continueTo, newAt: new Map() }
  }

  card.continuations.forEach((departureIndex, i) => continueTo.set(i + 1, departureIndex))
  const embeddedAt = new Map<number, number>()
  card.continuations.forEach((departureIndex, i) => embeddedAt.set(departureIndex, card.arrival[i + 1]))
  const newAt = new Map<number, number>()
  card.departure.forEach((size, index) => {
    const extra = size - (embeddedAt.get(index) ?? 0)
    if (extra > 0) newAt.set(index, extra)
  })
  return { isThrow: true, continueTo, newAt }
}

// Generous bound: a traced ball either resolves within a small multiple of
// the period or the sequence has a group that's never actually thrown
// (parked aloft forever) — either way, not worth tracing further.
const MAX_TRACE_MULTIPLIER = 64

function traceHeight(steps: CardStep[], throwBeat: number, startDeparture: number): number | null {
  const period = steps.length
  const maxSteps = period * MAX_TRACE_MULTIPLIER
  let position = startDeparture
  let beat = (throwBeat + 1) % period

  for (let elapsed = 1; elapsed <= maxSteps; elapsed++) {
    const step = steps[beat]
    if (step.isThrow && position === 0) return elapsed
    const next = step.continueTo.get(position)
    if (next === undefined) return null
    position = next
    beat = (beat + 1) % period
  }
  return null
}

/** Reads the per-beat multiplex throw heights off a closed card sequence, or null if it doesn't close or a thrown ball's landing can't be resolved. */
export function siteswapFromCards(cards: JugglingCard[]): number[][] | null {
  if (!isClosedSequence(cards)) return null

  const steps = cards.map(precomputeStep)
  const period = steps.length
  const throws: number[][] = []

  for (let beat = 0; beat < period; beat++) {
    const thrown: number[] = []
    if (steps[beat].isThrow) {
      for (const [departureIndex, count] of steps[beat].newAt) {
        const height = traceHeight(steps, beat, departureIndex)
        if (height === null) return null
        for (let i = 0; i < count; i++) thrown.push(height)
      }
    }
    thrown.sort((a, b) => b - a)
    throws.push(thrown)
  }

  return throws
}

/**
 * Formats throws as siteswap notation and reports validity. Notation is
 * built here (reusing `throwToChar`, the same height<->letter helper the
 * Siteswap Matrix app uses) rather than via `VanillaSiteswap.toString()`,
 * because that method renders an empty (rest) beat as "[]" instead of "0".
 * `isValid` is still delegated to the library.
 */
export function formatThrows(throws: number[][]): { notation: string; isValid: boolean } {
  const notation = throws
    .map((beat) => {
      if (beat.length === 0) return '0'
      if (beat.length === 1) return throwToChar(beat[0])
      return `[${beat.map(throwToChar).join('')}]`
    })
    .join('')
  const vanilla = new VanillaSiteswap(throws)
  return { notation, isValid: vanilla.isValid }
}

type CardsResult = { cards: JugglingCard[]; balls: number; multiplex: number } | { error: string }

function cardsFromThrows(throws: number[][]): CardsResult {
  const period = throws.length
  if (period === 0) return { error: 'Empty pattern.' }

  const maxHeight = Math.max(0, ...throws.flat())
  const mod = (n: number) => ((n % period) + period) % period

  const offsetsAt = (beat: number): Map<number, number> => {
    const counts = new Map<number, number>()
    for (let distance = 1; distance <= maxHeight; distance++) {
      const source = mod(beat - distance)
      for (const height of throws[source]) {
        if (height >= distance) counts.set(height - distance, (counts.get(height - distance) ?? 0) + 1)
      }
    }
    return counts
  }

  const groupsAt = (beat: number): [number, number][] =>
    [...offsetsAt(beat).entries()].sort((a, b) => a[0] - b[0])

  const cards: JugglingCard[] = []
  for (let beat = 0; beat < period; beat++) {
    const arrivalGroups = groupsAt(beat)
    const departureGroups = groupsAt(mod(beat + 1))
    const landingNow = arrivalGroups.find(([offset]) => offset === 0)?.[1] ?? 0
    if (landingNow !== throws[beat].length) {
      return { error: `Beat ${beat + 1}: ${landingNow} ball(s) land but ${throws[beat].length} were thrown.` }
    }

    const continuations: number[] = []
    for (const [offset] of arrivalGroups) {
      if (offset === 0) continue
      const targetIndex = departureGroups.findIndex(([depOffset]) => depOffset === offset - 1)
      if (targetIndex === -1) {
        return { error: `Beat ${beat + 1}: could not match a continuing group to the next beat.` }
      }
      continuations.push(targetIndex)
    }

    cards.push({
      arrival: arrivalGroups.map(([, count]) => count),
      departure: departureGroups.map(([, count]) => count),
      continuations,
      isThrow: throws[beat].length > 0,
    })
  }

  const balls = cards[0].arrival.reduce((a, b) => a + b, 0)
  const multiplex = Math.max(1, ...cards.flatMap((c) => [...c.arrival, ...c.departure]))
  return { cards, balls, multiplex }
}

/** Parses siteswap notation (via universal-siteswap, the same parser the Trainer panel uses) and reconstructs the unique card sequence producing it. */
export function cardsFromSiteswap(pattern: string): CardsResult {
  const trimmed = pattern.trim()
  if (!trimmed) return { error: 'Enter a siteswap.' }

  let parsed: Siteswap
  try {
    parsed = Siteswap.Parse(trimmed)
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Invalid siteswap.' }
  }
  if (!parsed.isValid) return { error: parsed.errorMessage || 'Invalid siteswap.' }

  let vanilla: VanillaSiteswap
  try {
    vanilla = parsed.toVanilla()
  } catch {
    return { error: 'Cards only model a single async juggler (no sync or passing patterns).' }
  }

  // universal-siteswap encodes a rest beat as `[0]` rather than `[]`; normalize
  // that here (at the boundary where its convention enters) so `cardsFromThrows`
  // can stay agnostic and keep assuming "empty array = rest" throughout.
  return cardsFromThrows(vanilla.throws.map((beat) => beat.filter((height) => height > 0)))
}
