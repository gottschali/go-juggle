// Touch input for the game: a swipe up from the throwing hand's side throws,
// as high as the point on the stage the swipe ends at, to the side the swipe
// ends on (an even throw stays on the hand's side, an odd one crosses). Hand 0
// is on the right of the stage, as drawn.

/** Whether the device has a touch screen, to offer swiping rather than keys. */
export const hasTouch = () =>
  typeof window !== 'undefined' && (navigator.maxTouchPoints > 0 || 'ontouchstart' in window)

export interface Point {
  x: number
  y: number
}

/**
 * Where the hands are drawn, as a fraction of the stage's height from its
 * top. Throw heights are measured up from here, one band per height, the
 * same for reading a swipe and for drawing the scale and the targets.
 */
export const HAND_LINE = 0.92

/** Where a throw of `height` is drawn, as a fraction of the stage's height from its top. */
export const heightToY = (height: number, maxHeight: number) => HAND_LINE - height / (maxHeight + 1)

/** The throw height a point on the stage stands for: how far above the hands it is, in bands. */
export const yToHeight = (y: number, stageHeight: number, maxHeight: number) =>
  (HAND_LINE - y / stageHeight) * (maxHeight + 1)

interface SwipeOptions {
  start: Point
  end: Point
  /** The stage's size, to tell its two sides apart and place the throw heights on it. */
  width: number
  height: number
  /** The hand that throws on this beat: 0 on the right, 1 on the left. */
  hand: 0 | 1
  maxHeight: number
  /**
   * The throws the state allows, when only those can be keyed (the easiest
   * hints). A swipe then resolves to the nearest of them, so a short flick
   * for a 1 is never read as a throw that is refused.
   */
  valid?: number[]
  /**
   * The throw the pattern asks for now, when there is one (Levels and
   * Pattern, which show it). A swipe ending within a height of it, on
   * either side, is taken for it: the player knows the throw, and only
   * their finger was off.
   */
  due?: number
}

/** The shortest swipe, in throw heights, that counts as a throw at all. */
const MIN_SWIPE = 0.25

/** How far, in throw heights, a swipe may end from the throw due and still be it. */
export const DUE_TOLERANCE = 1.5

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

/** How far up a swipe went, in throw heights. */
const travel = (start: Point, end: Point, height: number, maxHeight: number) =>
  ((start.y - end.y) / height) * (maxHeight + 1)

/**
 * Whether a swipe up began on the side of the hand that does not throw now.
 * A tap or a short swipe is not one, whichever side it is on.
 */
export function startsOnWrongSide({
  start,
  end,
  width,
  height,
  maxHeight,
  hand,
}: Pick<SwipeOptions, 'start' | 'end' | 'width' | 'height' | 'maxHeight' | 'hand'>): boolean {
  return travel(start, end, height, maxHeight) >= 0.5 && regionOf(start, width, hand) === 'other'
}

/**
 * The throw a swipe stands for, or null when it is not one: a tap, or a swipe
 * that began on the side of the hand that doesn't throw now. It is as high as
 * the point the swipe ends at, on the scale drawn up from the hands, so a
 * swipe starts low and reaches the height's band. Ending on the throwing
 * hand's own side means an even throw, ending across means an odd one, and
 * ending in the middle zone means either, so the nearest height. Near the
 * throw due (see `due`), it is that throw. There is no swipe for a 0: with
 * no ball to throw, doing nothing is the throw.
 */
export function swipeHeight({
  start,
  end,
  width,
  height,
  hand,
  maxHeight,
  valid,
  due,
}: SwipeOptions): number | null {
  if (regionOf(start, width, hand) === 'other') return null
  if (travel(start, end, height, maxHeight) < MIN_SWIPE) return null
  const reach = yToHeight(end.y, height, maxHeight)

  if (due !== undefined && due >= 1 && due <= maxHeight && Math.abs(reach - due) <= DUE_TOLERANCE) {
    return due
  }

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
    .reduce((best, h) => (Math.abs(h - reach) < Math.abs(best - reach) ? h : best))
}
