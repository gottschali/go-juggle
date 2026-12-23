/**
 * The turns a spinning prop makes on a throw of this height (in beats),
 * as jugglers count them: none below a 3, a single on a 3, a double on a 5,
 * one more every two heights.
 */
export const autoSpinTurns = (height: number): number =>
  height < 3 ? 0 : Math.floor((height - 1) / 2)
