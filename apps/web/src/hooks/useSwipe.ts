import { useRef, type TouchEvent } from 'react'

/** How far a swipe must travel sideways to count. */
const DISTANCE_PX = 60

/**
 * Which way a touch moved, if it was a sideways swipe: far enough, and more
 * horizontal than vertical, so a scroll is not one.
 */
export function swipeDirection(dx: number, dy: number): 'left' | 'right' | null {
  if (Math.abs(dx) < DISTANCE_PX || Math.abs(dx) < 2 * Math.abs(dy)) return null
  return dx < 0 ? 'left' : 'right'
}

/** Controls a swipe should leave alone: dragging a slider or placing a cursor is not a swipe. */
const IGNORED = 'input, textarea, select, [role=slider], [role=combobox]'

/**
 * Touch handlers for an element that reacts to a sideways swipe: spread them
 * on it. A swipe that starts on a text field or a slider is left to it, and
 * nothing happens while `enabled` is false.
 */
export function useSwipe({
  onSwipe,
  enabled = true,
}: {
  onSwipe: (direction: 'left' | 'right') => void
  enabled?: boolean
}) {
  const start = useRef<{ x: number; y: number } | null>(null)
  return {
    onTouchStart: (e: TouchEvent) => {
      const target = e.target instanceof Element ? e.target : null
      if (!enabled || e.touches.length !== 1 || target?.closest(IGNORED)) {
        start.current = null
        return
      }
      start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
    },
    onTouchEnd: (e: TouchEvent) => {
      const from = start.current
      start.current = null
      if (!from || !enabled) return
      const touch = e.changedTouches[0]
      const direction = swipeDirection(touch.clientX - from.x, touch.clientY - from.y)
      if (direction) onSwipe(direction)
    },
  }
}
