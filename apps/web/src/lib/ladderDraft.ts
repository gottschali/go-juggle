import type { Ladder } from '../api/types'
import { orbitsOf } from './siteswapExplorer'
import { formatThrows } from './siteswapNotation'

/**
 * A ladder made here from throw heights, for the pattern being edited or one
 * that is not a siteswap (the Go library only describes valid patterns, and a
 * drag cannot wait on it). It knows the landing sites and their orbits, not
 * which prop is which: a throw's prop is its orbit, so colouring by prop
 * shows the orbits until the real ladder arrives. `draft` marks that.
 */
export interface DraftLadder extends Ladder {
  draft: true
}

/** The throws made before beat 0 that are still in the air at it. */
function incomingThrows(
  throws: number[],
  beatOrbit: number[],
  numbered: Map<number, number>,
): Ladder['throws'] {
  const period = throws.length
  const out: Ladder['throws'] = []
  for (let beat = -Math.max(0, ...throws); beat < 0; beat++) {
    const site = ((beat % period) + period) % period
    const height = throws[site]
    if (height <= 0 || beat + height < 0) continue
    const orbit = numbered.get(beatOrbit[site]) ?? 0
    out.push({
      beat,
      hand: ((beat % 2) + 2) % 2,
      height,
      to: (((beat + height) % 2) + 2) % 2,
      prop: orbit,
      orbit,
    })
  }
  return out
}

export function draftLadder(throws: number[], beats: number = throws.length): DraftLadder {
  const period = throws.length
  const { beatOrbit } = orbitsOf(throws)
  // a gap is no throw and belongs to no orbit; number the others from 0
  const numbered = new Map<number, number>()
  throws.forEach((h, site) => {
    if (h > 0 && !numbered.has(beatOrbit[site])) numbered.set(beatOrbit[site], numbered.size)
  })
  const flights: Ladder['throws'] = []
  for (let beat = 0; beat < beats; beat++) {
    const height = throws[beat % period]
    if (height <= 0) continue
    const orbit = numbered.get(beatOrbit[beat % period]) ?? 0
    flights.push({ beat, hand: beat % 2, height, to: (beat + height) % 2, prop: orbit, orbit })
  }
  const span = period % 2 === 1 ? 2 * period : period
  return {
    draft: true,
    notation: formatThrows(throws),
    jugglers: 1,
    props: Math.round(throws.reduce((sum, h) => sum + h, 0) / Math.max(1, period)),
    orbits: numbered.size,
    period,
    step: 1,
    span,
    full_period: span,
    beats,
    throws: flights,
    incoming: incomingThrows(throws, beatOrbit, numbered),
  }
}

/** Whether a ladder was made here from heights (draftLadder), not by the library. */
export function isDraftLadder(model: Ladder): model is DraftLadder {
  return 'draft' in model && model.draft === true
}
