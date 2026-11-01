// What to draw when a run ends on a clash: the recent throws on a time axis,
// with the arcs that came down together or the beat that had nothing to throw
// marked, built from the game's own bookkeeping of the balls in the air.

import type { ArcProblems } from '../siteswapExplorer'
import { throwHeight, type GameState } from './engine'

/** How many throws before the failing one the diagram shows. */
const LOOKBACK = 8

export interface FailureDiagram {
  /** The recent throws, then the one that ended the run. */
  throws: number[]
  /** The beat the first of `throws` was made on. */
  firstBeat: number
  problems: ArcProblems
}

/**
 * The diagram for a run that ended on a collision (the throw lands where a
 * ball already comes down), a throw from an empty hand, or a ball dropped.
 * Null for any other ending. A ball thrown before the diagram's window (or
 * before play began) is not drawn, though its landing still is.
 */
export function failureDiagram(game: GameState): FailureDiagram | null {
  if (game.status !== 'over' || game.attempt === null) return null
  const { reason, attempt, beat } = game
  if (reason !== 'collision' && reason !== 'no-ball' && reason !== 'dropped') return null

  const firstBeat = Math.max(0, beat - LOOKBACK)
  const throws = [...game.history.slice(firstBeat)].map((c) => throwHeight(c) ?? 0)
  throws.push(attempt)
  const here = beat - firstBeat
  const inWindow = (throwBeat: number) => (throwBeat >= firstBeat ? [throwBeat - firstBeat] : [])

  if (reason === 'no-ball') return { throws, firstBeat, problems: { arcs: [], empty: [here] } }
  if (reason === 'collision') {
    const clash = game.flights.find((f) => f.landBeat === beat + attempt)
    const arcs = [here, ...(clash ? inWindow(clash.throwBeat) : [])]
    return { throws, firstBeat, problems: { arcs, empty: [] } }
  }
  const dropped = game.flights.find((f) => f.landBeat === beat)
  return {
    throws,
    firstBeat,
    problems: { arcs: dropped ? inWindow(dropped.throwBeat) : [], empty: [] },
  }
}
