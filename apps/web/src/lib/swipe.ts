// What a drag of a card in the swipe view (TrickSwipeView) means once it
// is let go: on to the next trick, back to the previous one, or save it.

export type SwipeAction = 'next' | 'previous' | 'save'

/** A drag shorter than this many pixels is a tap, never a swipe. */
export const SWIPE_MIN_PX = 60

/** A drag counts as a swipe past this share of the card's width (or SWIPE_MIN_PX, if more). */
export const SWIPE_SHARE = 0.25

/** A pointer that moves less than this has not started a drag: a tap on a link stays a tap. */
export const DRAG_START_PX = 8

/**
 * The action a drag of (dx, dy) pixels on a card `width` wide asks for, or
 * null for one too short to count. Dragging the card left brings the next
 * trick in, right the previous one, and up saves the trick. A drag counts
 * along its main direction only, so a sloppy sideways swipe still moves
 * on rather than saving.
 */
export function swipeAction(dx: number, dy: number, width: number): SwipeAction | null {
  const threshold = Math.max(SWIPE_MIN_PX, width * SWIPE_SHARE)
  if (-dy > threshold && -dy > Math.abs(dx)) return 'save'
  if (Math.abs(dx) > threshold && Math.abs(dx) >= Math.abs(dy)) return dx < 0 ? 'next' : 'previous'
  return null
}

/** Whether a pointer that has moved (dx, dy) since it went down is dragging the card. */
export function isDragging(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) >= DRAG_START_PX
}
