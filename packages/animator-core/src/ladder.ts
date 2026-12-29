import type { SimInput, SimThrow } from './types'

/** A throw as the siteswap engine gives it. */
export type LadderThrow = Omit<SimThrow, 'index'> & { index?: number }

export const simThrow = (t: LadderThrow): SimThrow => ({
  beat: t.beat,
  hand: t.hand,
  index: t.index ?? 0,
  height: t.height,
  to: t.to,
  prop: t.prop,
  orbit: t.orbit,
  ...(t.tossed && { tossed: true }),
})

/**
 * The part of the siteswap engine's ladder (`/siteswap/ladder`, or the wasm
 * module's `ladder`) the animator reads. Structural, so this package needs
 * neither the engine nor the web app's generated API types.
 */
export interface LadderInput {
  period: number
  full_period: number
  /** Grid beats a written beat takes, for a polyrhythm. */
  unit?: number
  throws: LadderThrow[]
  /** The throws into an excited pattern from the ground state, at negative beats. */
  entry?: LadderThrow[]
}

/**
 * A solo pattern's ladder over its full period as buildSim's input, its
 * entry before it if asked for.
 */
export const simInputFromLadder = (ladder: LadderInput, entry = false): SimInput => ({
  period: ladder.period,
  fullPeriod: ladder.full_period,
  unit: ladder.unit,
  throws: ladder.throws.map(simThrow),
  ...(entry && ladder.entry?.length && { entry: ladder.entry.map(simThrow) }),
})
