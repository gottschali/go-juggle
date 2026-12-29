import { sampleTrack } from './curve'
import type { Sim, Vec3 } from './types'

/**
 * Where the nth of a pile of props waiting in a hand sits, in prop radii
 * across and up: a pyramid lying in the palm, the last ones on top.
 */
export function pileSpot(n: number, count: number): [number, number] {
  // the bottom row takes half of them or a little more: 1, 2, 2+1, 2+2, 3+2
  let row = 0
  let left = count
  let at = n
  for (;;) {
    const wide = left <= 2 ? left : Math.ceil(left / 2)
    if (at < wide) return [2 * at - (wide - 1), row * Math.sqrt(3)]
    at -= wide
    left -= wide
    row++
  }
}

/** How a prop waits in a hand before the pattern has thrown it. */
export interface WaitingProp {
  hand: number
  /** The beat it is first thrown on. */
  until: number
  /** Where it waits, from the hand (see pileSpot). */
  spot: [number, number]
  /** Thrown to the juggler later (SimInput's `arrives`), so it isn't there until then. */
  away?: true
}

/**
 * How the pattern starts, from its entry or else beat 0 of the sim: each
 * prop waits in the hand that is the first to throw it, the next to go on
 * top. One per ball; a sim's tracks have their props only from their first
 * throw on.
 */
export function waitingProps(sim: Sim): WaitingProp[] {
  const waiting = sim.ballSegs.map(([first]): WaitingProp => ({
    hand: first?.hand ?? 0,
    until: first?.t0 ?? 0,
    spot: [0, 0],
    // a flight no hand threw
    ...(first?.kind === 'flight' && first.hand === undefined && { away: true }),
  }))
  for (const hand of [0, 1]) {
    const pile = waiting.filter((w) => w.hand === hand && !w.away).sort((a, b) => b.until - a.until)
    pile.forEach((w, n) => (w.spot = pileSpot(n, pile.length)))
  }
  return waiting
}

/**
 * Where ball `i` is at beat `tB` of a start: on its track once it has been
 * thrown, and until then in its hand, moving with it. As the hand comes to
 * throw it, it moves from its place in the pile to where the throw has it.
 * `radius` is how big (cm) the props are drawn, across and up: a view that
 * stretches the pattern sideways makes them narrower in it.
 */
export function sampleStart(
  sim: Sim,
  i: number,
  waiting: WaitingProp,
  tB: number,
  beatDur: number,
  [across, up]: [number, number],
): Vec3 {
  const track = sim.ballSegs[i]
  const { hand, until, spot } = waiting
  if (tB >= until) return sampleTrack(track, tB, beatDur)
  const handSegs = sim.handSegs[hand]
  const at = sampleTrack(handSegs, tB, beatDur)
  const thrownFrom = sampleTrack(track, until, beatDur)
  const handThen = sampleTrack(handSegs, until, beatDur)
  const dwell = handSegs.find((s) => s.t1 === until)
  const u = dwell ? Math.max(0, (tB - dwell.t0) / (dwell.t1 - dwell.t0)) : 0
  const k = u * u * (3 - 2 * u)
  const pile: Vec3 = [spot[0] * across, 0, spot[1] * up]
  return [0, 1, 2].map((a) => at[a] + pile[a] + (thrownFrom[a] - handThen[a] - pile[a]) * k) as Vec3
}

/** How long the props rest in the hands before a start, in seconds: long enough to read a "Go!". */
const REST_SECONDS = 0.9

/**
 * Where a start is: the seconds the props still rest in the hands, and then
 * the sim's beat, from the hands' first move through the opening. From `loop.start` on it is the pattern's own loop.
 */
export interface StartClock {
  wait: number
  beat: number
}

export const startClock = (sim: Sim): StartClock => ({
  wait: REST_SECONDS,
  // a hand's first move is the hold that ends in its first throw
  beat: Math.min(...sim.handSegs.flatMap((segs) => segs[0]?.t0 ?? [])),
})

/** Moves a start on by `seconds`, the beats passing at `beatsPerSecond` once the rest is over. */
export function advanceStart(clock: StartClock, seconds: number, beatsPerSecond: number) {
  clock.beat += Math.max(0, seconds - clock.wait) * beatsPerSecond
  clock.wait = Math.max(0, clock.wait - seconds)
}

/** Whether the props still rest in the hands: when to show that it is about to start. */
export const atRest = (clock: StartClock): boolean => clock.wait > 0

/** The beat a start is over by: its entry made, and every prop thrown. */
export const allThrownBy = (waiting: WaitingProp[]): number =>
  Math.max(0, ...waiting.map((w) => w.until))
