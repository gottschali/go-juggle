import type { Ladder } from '../api/types'

/** A hand of a juggler: right or left. */
export type Side = 'R' | 'L'

/** One throw of a juggler, as a passing pattern's throw table lists it. */
export interface JugglerThrow {
  /** The beat it is thrown on. */
  beat: number
  hand: Side
  /** Beats until it lands. */
  height: number
  /** Whether another juggler catches it. */
  pass: boolean
  /** The juggler who catches it, counting from 0. */
  catcher: number
  catchHand: Side
  /**
   * For a pass, whether it is straight, to the catcher's opposite hand (a
   * right hand's pass to the partner's left), rather than crossed.
   */
  straight?: boolean
  /** The beat it lands on. */
  lands: number
}

/** What one juggler of a passing pattern holds at the start and throws. */
export interface JugglerSheet {
  juggler: number
  /** The props in each hand at the start: [right, left]. */
  start: [number, number]
  throws: JugglerThrow[]
}

/** Each juggler has two hands in a ladder, right (even) then left. */
export const sideOf = (hand: number): Side => (hand % 2 === 0 ? 'R' : 'L')

/**
 * Each juggler's start position and throws, read off a ladder (best one
 * span long, so the hands are back where they started). A hand starts with
 * the props that land in it before it has thrown any: the throws still in
 * the air at beat 0. A juggler is a letter in the app: 0 is A.
 */
export function jugglerSheets(ladder: Ladder): JugglerSheet[] {
  const sheets: JugglerSheet[] = Array.from({ length: ladder.jugglers }, (_, juggler) => ({
    juggler,
    start: [0, 0],
    throws: [],
  }))
  for (const flight of ladder.incoming) {
    sheets[Math.floor(flight.to / 2)].start[flight.to % 2]++
  }
  const throws = ladder.throws.toSorted((a, b) => a.beat - b.beat || a.hand - b.hand)
  for (const flight of throws) {
    const juggler = Math.floor(flight.hand / 2)
    const catcher = Math.floor(flight.to / 2)
    const pass = catcher !== juggler
    sheets[juggler].throws.push({
      beat: flight.beat,
      hand: sideOf(flight.hand),
      height: flight.height,
      pass,
      catcher,
      catchHand: sideOf(flight.to),
      straight: pass ? sideOf(flight.hand) !== sideOf(flight.to) : undefined,
      lands: flight.beat + flight.height,
    })
  }
  return sheets
}

/** A juggler's letter: A for the first. */
export const jugglerName = (juggler: number) => String.fromCharCode(65 + juggler)
