// How big the full state graph of a props/max height pair is, without
// building it: rendering one with thousands of states freezes the page,
// so the Info page asks before drawing a big one.

/** n choose k, exactly for the sizes involved here (well within 2^53). */
export function binomial(n: number, k: number): number {
  if (k < 0 || k > n) return 0
  k = Math.min(k, n - k)
  let result = 1
  for (let i = 1; i <= k; i++) result = (result * (n - k + i)) / i
  return Math.round(result)
}

export interface StateGraphSize {
  states: number
  transitions: number
}

/**
 * The size of the vanilla state graph of props props and throws up to
 * maxHeight. A state is a choice of which of the maxHeight beats ahead
 * hold a prop. A state with a prop landing now can throw it to any of the
 * maxHeight - props + 1 beats left free; one without can only wait (a 0).
 */
export function stateGraphSize(props: number, maxHeight: number): StateGraphSize {
  const states = binomial(maxHeight, props)
  const landing = binomial(maxHeight - 1, props - 1)
  const waiting = binomial(maxHeight - 1, props)
  return { states, transitions: landing * (maxHeight - props + 1) + waiting }
}

/**
 * The size of the state graph of solo sync patterns of props props and
 * throws up to maxHeight. Both hands throw together, even heights only, so
 * a state is a choice of which of the maxHeight / 2 throws ahead of each
 * hand hold a prop. Each prop landing now is thrown, straight or crossed,
 * to one of the throws ahead left free, two of them in either order, and a
 * state with none landing waits.
 */
export function syncStateGraphSize(props: number, maxHeight: number): StateGraphSize {
  const slots = 2 * Math.floor(maxHeight / 2)
  const both = binomial(slots - 2, props - 2)
  const one = 2 * binomial(slots - 2, props - 1)
  const none = binomial(slots - 2, props)
  const freeForBoth = slots - props + 2
  const freeForOne = slots - props + 1
  return {
    states: binomial(slots, props),
    transitions: both * freeForBoth * (freeForBoth - 1) + one * freeForOne + none,
  }
}

/**
 * Above this many states the full graph waits for the user to ask for it.
 * 5 props up to height 9 (126 states) still draws comfortably; 7 props up
 * to height 13, e.g. db97531, (1716) does not.
 */
export const LARGE_STATE_GRAPH = 300

export const isLargeStateGraph = (size: StateGraphSize) => size.states > LARGE_STATE_GRAPH
