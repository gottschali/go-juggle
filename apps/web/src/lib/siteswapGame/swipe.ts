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
  /**
   * The throws the state allows, when only those can be keyed (the easiest
   * hints). A swipe then resolves to the nearest of them, so a short flick
   * for a 1 is never read as a throw that is refused.
   */
  valid?: number[]
}

/** The shortest swipe, in throw heights, that counts as a throw at all. */
const MIN_SWIPE = 0.25

/**
 * Half the width of the neutral middle zone, as a fraction of the stage's
 * width. A swipe may begin or end there whichever hand throws, and whether
 * the throw crosses or not.
 */
export const MIDDLE_ZONE = 0.15

/** Where along the stage a point is, as the throwing hand sees it. */
type Region = 'own' | 'middle' | 'other'

function regionOf(p: Point, width: number, hand: 0 | 1): Region {
  if (Math.abs(p.x - width / 2) < width * MIDDLE_ZONE) return 'middle'
  // Hand 0 is drawn on the right of the stage, hand 1 on the left.
  return p.x > width / 2 === (hand === 0) ? 'own' : 'other'
}

/**
 * Whether a swipe up began on the side of the hand that does not throw now.
 * A tap or a short swipe is not one, whichever side it is on.
 */
export function startsOnWrongSide({
  start,
  end,
  width,
  unit,
  hand,
}: Pick<SwipeOptions, 'start' | 'end' | 'width' | 'unit' | 'hand'>): boolean {
  return (start.y - end.y) / unit >= 0.5 && regionOf(start, width, hand) === 'other'
}

/**
 * The throw a swipe stands for, or null when it is not one: a tap, or a swipe
 * that began on the side of the hand that doesn't throw now. It is as high as
 * the swipe is long. Ending on the throwing hand's own side means an even
 * throw, ending across means an odd one, and ending in the middle zone means
 * either, so the nearest height. There is no swipe for a 0: with no ball to
 * throw, doing nothing is the throw.
 */
export function swipeHeight({
  start,
  end,
  width,
  unit,
  hand,
  maxHeight,
  valid,
}: SwipeOptions): number | null {
  if (regionOf(start, width, hand) === 'other') return null
  const up = (start.y - end.y) / unit
  if (up < MIN_SWIPE) return null

  const region = regionOf(end, width, hand)
  const pool = (valid ?? Array.from({ length: maxHeight }, (_, i) => i + 1)).filter(
    (h) => h >= 1 && h <= maxHeight,
  )
  // Ending on the own side is an even throw, across an odd one, in the middle either.
  const onSide =
    region === 'middle' ? pool : pool.filter((h) => h % 2 === (region === 'other' ? 1 : 0))
  const candidates = onSide.length > 0 ? onSide : valid ? pool : []
  if (candidates.length === 0) return null
  // The nearest height; on a tie, the lower.
  return [...candidates]
    .sort((a, b) => a - b)
    .reduce((best, h) => (Math.abs(h - up) < Math.abs(best - up) ? h : best))
}
