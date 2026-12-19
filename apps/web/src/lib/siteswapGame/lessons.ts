// What the lessons before level 1 play.

/** The cascade's throw: the demo starts with it and the timing lesson plays it. */
export const DEMO_THROW = 3

/** What the demo plays, once: 3s, a 441, 3s, a 55500. Three balls throughout. */
export const DEMO_PATTERN = [3, 3, 3, 3, 4, 4, 1, 3, 3, 5, 5, 5, 0, 0]
export const DEMO_MAX_HEIGHT = 5

/** How many 3s the timing lesson asks for. */
export const TIMING_THROWS = 8

/**
 * The second lesson, a step at a time and with no clock: the pattern each
 * step is played in, and how many of its throws are asked for. A single
 * high, middle and low throw, two in a row, then a 0, a hole.
 */
export const FIRST_THROWS: { throws: number[]; count: number }[] = [
  { throws: [5, 3, 1], count: 1 },
  { throws: [4, 4, 1], count: 1 },
  { throws: [1, 4, 4], count: 1 },
  { throws: [5, 3, 1], count: 2 },
  { throws: [5, 5, 5, 0, 0], count: 5 },
]
