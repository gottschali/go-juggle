// Touch input for the game: a swipe up from the throwing hand's side throws,
// as high as the swipe is long, to the side the swipe ends on (an even throw
// stays on the hand's side, an odd one crosses). Hand 0 is on the right of the
// stage, as drawn.

export interface Point {
  x: number
  y: number
}

interface SwipeOptions {
  start: Point
  end: Point
  /** The stage's width, to tell its two sides apart. */
  width: number
  /** How far a swipe goes per unit of throw height, in the same unit as the points. */
  unit: number
  /** The hand that throws on this beat: 0 on the right, 1 on the left. */
  hand: 0 | 1
  maxHeight: number
}

/**
 * Half the width of the neutral middle zone, as a fraction of the stage's
 * width: a swipe ending there counts as crossing to the other hand, so the
 * far side need not be hit exactly.
 */
export const MIDDLE_ZONE = 0.15

/** The side of the stage a point is on: true for the right. */
const onRight = (p: Point, width: number) => p.x > width / 2

/**
 * The throw a swipe stands for, or null when it is not one: a tap, or a swipe
 * that began on the side of the hand that doesn't throw now. A swipe ends
 * across, or in the middle zone, for an odd throw and on its own side for an even one.
 *  There is no swipe
 * for a 0: with no ball to throw, doing nothing is the throw.
 */
export function swipeHeight({
  start,
  end,
  width,
  unit,
  hand,
  maxHeight,
}: SwipeOptions): number | null {
  if (onRight(start, width) !== (hand === 0)) return null
  const up = (start.y - end.y) / unit
  if (up < 0.5) return null

  const raw = Math.min(Math.max(Math.round(up), 1), maxHeight)
  // The side the swipe ends on decides odd or even; take the nearest throw of that parity.
  const inMiddle = Math.abs(end.x - width / 2) < width * MIDDLE_ZONE
  const crosses = inMiddle || onRight(end, width) !== onRight(start, width)
  if (raw % 2 === (crosses ? 1 : 0)) return raw
  const candidates = [raw - 1, raw + 1].filter((h) => h >= 1 && h <= maxHeight)
  if (candidates.length === 0) return null
  return candidates.reduce((best, h) => (Math.abs(h - up) < Math.abs(best - up) ? h : best))
}
