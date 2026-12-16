// The rules of the Siteswap Game: a run is a walk on the siteswap state graph.
//
// A state says which upcoming beats a ball lands on, and a throw is an edge
// out of it (see pkg/siteswap's VanillaState.Transition). The graph itself,
// every state of N props up to a height and every throw between them, comes
// from the Go library over WASM (fetchGraphJSON), and a pattern's start state
// from walkPattern, so this module only steps through them: no landing
// arithmetic of its own, and a graph with multiplex throws walks the same way.
//
// `step` is called once per beat with the throw the player keyed in. A throw is
// valid exactly when the current state has an edge for it; the run ends when
//   - no key came in time ("too-slow"),
//   - the key is not the throw a level or pattern asks for ("wrong-throw"),
//   - the hand is empty ("no-ball"), or holds a ball that was not thrown
//     ("dropped"), or the landing beat is taken ("collision"): no edge, or
//   - the throw is higher than the graph goes ("too-high").

import type { StateEdge, StateGraphData } from '../siteswapStateGraph'
import { walkPattern } from '../siteswapStateGraph'
import { parseVanillaThrows, throwToChar } from '../siteswapNotation'
import { canonicalRotation } from '../siteswapExplorer'
import i18next from 'i18next'

/** The height a key stands for: '7' is 7, 'a' is 10, ... 'z' is 35. */
export function throwHeight(char: string): number | null {
  return char.length === 1 ? (parseVanillaThrows(char)?.[0] ?? null) : null
}

/** A state graph indexed for walking. */
export interface WalkGraph {
  props: number
  /** The highest throw in the graph. */
  maxHeight: number
  data: StateGraphData
  /** The ground state, as the graph marks it. */
  ground: string
  /** The throw of `height` out of a state: keyed `${stateId}:${height}`. */
  edges: Map<string, StateEdge>
  out: Map<string, StateEdge[]>
  into: Map<string, StateEdge[]>
}

export function indexGraph(data: StateGraphData, props: number, maxHeight: number): WalkGraph {
  const edges = new Map<string, StateEdge>()
  const out = new Map<string, StateEdge[]>()
  const into = new Map<string, StateEdge[]>()
  for (const edge of data.edges) {
    edges.set(`${edge.source}:${edge.meta!.height}`, edge)
    out.set(edge.source, [...(out.get(edge.source) ?? []), edge])
    into.set(edge.target, [...(into.get(edge.target) ?? []), edge])
  }
  const ground = data.nodes.find((n) => n.meta?.ground)?.id
  if (ground === undefined) throw new Error('the state graph has no ground state')
  return { props, maxHeight, data, ground, edges, out, into }
}

/** The throws that can be made from a state, lowest first. */
export function validHeights(graph: WalkGraph, state: string): number[] {
  return (graph.out.get(state) ?? []).map((e) => e.meta!.height).sort((a, b) => a - b)
}

/** What a level or pattern asks for: these throws, once or forever. */
export interface Requirement {
  throws: number[]
  loop: boolean
}

/** A ball in the air (or about to be), for drawing. */
export interface Flight {
  id: number
  /** The beat it was thrown on; negative for a ball already up when play begins. */
  throwBeat: number
  /** The beat it comes down on, and must be thrown again. */
  landBeat: number
}

export type GameOverReason =
  | 'too-slow'
  | 'too-early'
  | 'wrong-side'
  | 'wrong-throw'
  | 'dropped'
  | 'no-ball'
  | 'collision'
  | 'too-high'

export const GAME_OVER_TEXT: Record<GameOverReason, string> = {
  get 'too-slow'() {
    return i18next.t('ui.tooSlow', 'Too slow')
  },
  get 'too-early'() {
    return i18next.t(
      'ui.tooEarlyWaitForTheMarkedPartOfTheBeat',
      'Too early: wait for the marked part of the beat',
    )
  },
  get 'wrong-side'() {
    return i18next.t(
      'ui.wrongSideTheSwipeHasToBeginOnTheHandThat',
      'Wrong side: the swipe has to begin on the hand that throws',
    )
  },
  get 'wrong-throw'() {
    return i18next.t('ui.wrongThrow', 'Wrong throw')
  },
  get dropped() {
    return i18next.t(
      'ui.aBallCameDownAndYouDidNotThrowIt',
      'A ball came down and you did not throw it',
    )
  },
  get 'no-ball'() {
    return i18next.t('ui.noBallToThrow', 'No ball to throw')
  },
  get collision() {
    return i18next.t('ui.twoBallsCameDownAtOnce', 'Two balls came down at once')
  },
  get 'too-high'() {
    return i18next.t(
      'ui.thatThrowIsHigherThanThisGameGoes',
      'That throw is higher than this game goes',
    )
  },
}

export type GameStatus = 'ready' | 'playing' | 'over' | 'complete'

/** The states visited since the walk last closed a loop, and the throws between them. */
export interface Trail {
  states: string[]
  throws: number[]
}

export interface GameState {
  status: GameStatus
  /** Throws made so far, which is also the number of the beat now due. */
  beat: number
  /** The state of the props now. */
  state: string
  flights: Flight[]
  /** The highest throw so far, counting the pattern asked for and the balls up from the start. */
  peak: number
  /** The throws made, as keys. */
  history: string
  required: Requirement | null
  reason: GameOverReason | null
  /** The throw that ended the run (null when none was made); only on a game over. */
  attempt: number | null
  trail: Trail
  /** Prime patterns the walk has closed, as siteswaps in canonical rotation, in the order found. */
  discovered: string[]
}

/** The throw a level or pattern asks for on `beat`, if any. */
export function requiredAt(required: Requirement | null, beat: number): number | undefined {
  if (!required) return undefined
  return required.throws[required.loop ? beat % required.throws.length : beat]
}

/** Balls already up as play begins, in one per beat order: the soonest to land was thrown first. */
function startFlights(state: string): Flight[] {
  const landings = [...state].flatMap((c, beat) => (c === '1' ? [beat] : []))
  return landings.map((landBeat, i) => ({
    id: i,
    throwBeat: i - landings.length,
    landBeat,
  }))
}

/**
 * A new run. With a requirement it starts where that pattern's walk starts;
 * without, freestyle, from the ground state. Null if the graph cannot trace
 * the pattern (it has too low a height, say).
 */
export function createGame(graph: WalkGraph, required: Requirement | null): GameState | null {
  let start = graph.ground
  if (required) {
    const walk = walkPattern(required.throws.map(throwToChar).join(''), graph.data)
    if (!walk) return null
    start = walk.stateIds[0]
  }
  return {
    status: 'ready',
    beat: 0,
    state: start,
    flights: startFlights(start),
    peak: Math.max(
      0,
      ...(required?.throws ?? []),
      ...startFlights(start).map((f) => f.landBeat - f.throwBeat),
    ),
    history: '',
    required,
    reason: null,
    attempt: null,
    trail: { states: [start], throws: [] },
    discovered: [],
  }
}

/**
 * The part of each beat, counted back from the beat itself, in which a key
 * counts as that beat's throw. A key before it comes too early.
 */
export const INPUT_WINDOW = 0.7

/** Ends the run on a throw keyed before its window opened. */
export function endEarly(game: GameState, key: string): GameState {
  if (game.status !== 'playing') return game
  return over(game, 'too-early', throwHeight(key))
}

/** Ends the run on a swipe that began on the side of the hand that does not throw now. */
export function endWrongSide(game: GameState): GameState {
  if (game.status !== 'playing') return game
  return over(game, 'wrong-side', null)
}

const over = (game: GameState, reason: GameOverReason, attempt: number | null): GameState => ({
  ...game,
  status: 'over',
  reason,
  attempt,
})

/** Why a state has no throw of `height`. */
function whyNot(graph: WalkGraph, state: string, height: number): GameOverReason {
  if (height > graph.maxHeight) return 'too-high'
  if (state[0] !== '1') return 'no-ball'
  return height === 0 ? 'dropped' : 'collision'
}

/**
 * Extends a walk by a throw; when it lands on a state the trail already passed
 * through, the loop it closed is a prime pattern (no state repeats within it),
 * and the trail goes on from that state.
 */
export function extendTrail(
  trail: Trail,
  height: number,
  to: string,
): { trail: Trail; loop: number[] | null } {
  const at = trail.states.indexOf(to)
  if (at < 0) {
    return {
      trail: { states: [...trail.states, to], throws: [...trail.throws, height] },
      loop: null,
    }
  }
  const loop = [...trail.throws.slice(at), height]
  return {
    trail: { states: trail.states.slice(0, at + 1), throws: trail.throws.slice(0, at) },
    loop,
  }
}

export const patternName = (throws: number[]): string =>
  canonicalRotation(throws).map(throwToChar).join('')

/**
 * Plays the beat now due. `key` is the throw the player keyed in for it, or
 * null if they let the beat pass.
 */
export function step(graph: WalkGraph, game: GameState, key: string | null): GameState {
  if (game.status === 'over' || game.status === 'complete') return game
  // With no ball coming down, doing nothing is the throw: a 0.
  const height = key === null ? (game.state[0] === '1' ? null : 0) : throwHeight(key)
  if (height === null) return over(game, 'too-slow', null)
  if (height !== (requiredAt(game.required, game.beat) ?? height)) {
    return over(game, 'wrong-throw', height)
  }

  const edge = graph.edges.get(`${game.state}:${height}`)
  if (!edge) return over(game, whyNot(graph, game.state, height), height)

  const flights = game.flights.filter((f) => f.landBeat !== game.beat)
  const landing = game.flights.find((f) => f.landBeat === game.beat)
  if (landing && height > 0) {
    flights.push({ id: landing.id, throwBeat: game.beat, landBeat: game.beat + height })
  }
  const walked = extendTrail(game.trail, height, edge.target)
  const found = walked.loop ? patternName(walked.loop) : null
  const beat = game.beat + 1
  const finished =
    game.required !== null && !game.required.loop && beat >= game.required.throws.length
  return {
    ...game,
    status: finished ? 'complete' : 'playing',
    beat,
    state: edge.target,
    flights,
    peak: Math.max(game.peak, height),
    history: game.history + throwToChar(height),
    trail: walked.trail,
    discovered:
      found && !game.discovered.includes(found) ? [...game.discovered, found] : game.discovered,
  }
}
