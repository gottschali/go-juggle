// The rules of the Siteswap Game, as a pure state machine with no clock and
// no DOM: the game calls `step` once per beat with the throw the player keyed
// in, and gets back the next state, or the reason the run ended.
//
// A vanilla siteswap is juggled one throw per beat, one hand at a time. A
// ball thrown with height h on beat n comes down on beat n + h and must be
// thrown again then. A beat with no ball coming down is a 0. The run ends if
//   - no key came in time ("too-slow"),
//   - the key is not the throw the level asks for ("wrong-throw"),
//   - a ball comes down and the player throws a 0 ("dropped"),
//   - the player throws with nothing in the hand ("no-ball"), or
//   - two balls come down on the same beat ("collision").
// Those are the original Java game's rules. The notation facts (what a valid
// siteswap is) live in the Go engine; this only plays a pattern out.

export const THROW_CHARS = '0123456789abcdefghijklmnopqrstuvwxyz'

/** The height a key stands for: '7' is 7, 'a' is 10, ... 'z' is 35. */
export function throwHeight(char: string): number | null {
  const height = THROW_CHARS.indexOf(char.toLowerCase())
  return char.length === 1 && height >= 0 ? height : null
}

export function throwChar(height: number): string {
  return THROW_CHARS[height]
}

/** A ball in the air (or about to be). */
export interface Flight {
  id: number
  /** The beat it was thrown on; negative for a ball already up when play begins. */
  throwBeat: number
  /** The beat it comes down on, and must be thrown again. */
  landBeat: number
}

export type GameOverReason = 'too-slow' | 'wrong-throw' | 'dropped' | 'no-ball' | 'collision'

export const GAME_OVER_TEXT: Record<GameOverReason, string> = {
  'too-slow': 'Too slow',
  'wrong-throw': 'Wrong throw',
  dropped: 'A ball came down and you did not throw it',
  'no-ball': 'No ball to throw',
  collision: 'Two balls came down at once',
}

export type GameStatus = 'ready' | 'playing' | 'over' | 'complete'

export interface GameState {
  status: GameStatus
  /** Throws made so far, which is also the number of the beat now due. */
  beat: number
  flights: Flight[]
  /** The throws made, as keys. */
  history: string
  /** What the level asks for, throw by throw; null in freestyle. */
  required: string | null
  reason: GameOverReason | null
}

/** Balls already in the air as the pattern begins: those the pattern's past throws bring down. */
function levelStartFlights(pattern: string): Flight[] {
  const flights: Flight[] = []
  const highest = Math.max(...[...pattern].map((c) => throwHeight(c) ?? 0))
  let id = 0
  for (let beat = -highest; beat < 0; beat++) {
    const height = throwHeight(pattern[((beat % pattern.length) + pattern.length) % pattern.length])
    if (height !== null && height > 0 && beat + height >= 0) {
      flights.push({ id: id++, throwBeat: beat, landBeat: beat + height })
    }
  }
  return flights
}

/** A level: play exactly this pattern through. */
export function createLevelGame(pattern: string): GameState {
  return {
    status: 'ready',
    beat: 0,
    flights: levelStartFlights(pattern),
    history: '',
    required: pattern,
    reason: null,
  }
}

/** Freestyle: any throw the player likes, starting with `props` balls coming down one per beat. */
export function createFreestyleGame(props: number): GameState {
  const flights = Array.from({ length: props }, (_, i) => ({
    id: i,
    throwBeat: i - 3,
    landBeat: i,
  }))
  return { status: 'ready', beat: 0, flights, history: '', required: null, reason: null }
}

const over = (state: GameState, reason: GameOverReason): GameState => ({
  ...state,
  status: 'over',
  reason,
})

/**
 * Plays the beat now due. `key` is the throw the player keyed in for it, or
 * null if they let the beat pass.
 */
export function step(state: GameState, key: string | null): GameState {
  if (state.status === 'over' || state.status === 'complete') return state
  // Two balls arriving together is a collision whatever the player does.
  const landing = state.flights.filter((f) => f.landBeat === state.beat)
  if (landing.length > 1) return over(state, 'collision')
  const height = key === null ? null : throwHeight(key)
  if (height === null) return over(state, 'too-slow')
  if (state.required !== null && key?.toLowerCase() !== state.required[state.beat]) {
    return over(state, 'wrong-throw')
  }
  if (landing.length === 0 && height > 0) return over(state, 'no-ball')
  if (landing.length === 1 && height === 0) return over(state, 'dropped')

  const flights = state.flights.filter((f) => f.landBeat !== state.beat)
  if (height > 0) {
    flights.push({ id: landing[0].id, throwBeat: state.beat, landBeat: state.beat + height })
  }
  const beat = state.beat + 1
  const history = state.history + throwChar(height)
  const done = state.required !== null && beat >= state.required.length
  return {
    ...state,
    status: done ? 'complete' : 'playing',
    beat,
    flights,
    history,
  }
}

/** The largest throw height anywhere in the state: the pattern's, or the flights'. */
export function highestThrow(state: GameState): number {
  const fromPattern = state.required
    ? Math.max(...[...state.required].map((c) => throwHeight(c) ?? 0))
    : 0
  const fromFlights = Math.max(0, ...state.flights.map((f) => f.landBeat - f.throwBeat))
  return Math.max(fromPattern, fromFlights)
}
