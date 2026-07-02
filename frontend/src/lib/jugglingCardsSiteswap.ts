//
// Converts between BCKS card sequences (./jugglingCards.ts) and siteswap
// notation. The paper only defines cards and counts closed walks through
// them (Lemma 2/3, Theorem 12) — it does not specify this reconstruction,
// so it's original to this project and verified by round-tripping known
// patterns (see jugglingCardsSiteswap.test.ts and Task 5's round-trip tests).

import { VanillaSiteswap } from 'universal-siteswap'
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
  card.continuations.forEach((departureIndex, i) => continueTo.set(i + 1, departureIndex))

  if (!card.isThrow) {
    continueTo.set(0, 0) // identity: q1 also continues, straight across
    return { isThrow: false, continueTo, newAt: new Map() }
  }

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
